/* Real TypeScript services, isolated database/provider boundaries. No network or credits. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript');
const root = path.resolve(__dirname, '../src');
class AppError { constructor(message, statusCode = 400) { Object.assign(this, { message, statusCode }); } }
let metadataCalls = 0, providerCalls = 0, audioCalls = 0, metadataFails = false;
const config = { company: { id: 154 }, provider: 'groq', model: 'allam-2-7b', apiKey: 'private-test-key', usageMode: 'system' };
const ai = { resolveAIProviderConfig: async () => config, getCategoryAiChain: async () => [{ provider: 'wa_voice_local' }] };
function load(file, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Buffer, Map, Date, AbortController, require: name => {
    if (Object.prototype.hasOwnProperty.call(mocks, name)) return mocks[name];
    if (name === 'crypto') return require(name);
    throw new Error('Unexpected dependency: ' + name);
  } }, { filename: file });
  return module.exports;
}
const context = load('services/VoiceAgentService/VoiceContextService.ts', {
  axios: { get: async (url, options) => { metadataCalls++; assert.equal(options.maxRedirects, 0); assert.equal(options.timeout, 2500); if (metadataFails) throw Error('offline'); return { data: { context_window: 4096 } }; } },
  '../../errors/AppError': AppError, '../AIProviderService/AIProviderService': ai
});
const agent = { companyId: 154, prompt: 'Responda em português.', maxTokens: 100, knowledgeBase: [{ active: false, content: 'private-inactive' }, { active: true, content: 'public-active' }], maxMessages: 10 };
let providerError = null, audioError = null;
let completions = 0, debits = 0, fallbackEnabled = false;
const promptAi = load('services/AiExternalAgentServices/SystemPromptAiService.ts', {
  openai: class { constructor() { this.chat = { completions: { create: async () => { completions++; if (fallbackEnabled && completions === 1) throw { status: 503 }; return { choices: [{ message: { content: 'ok' } }] }; } } }; } },
  axios: {}, sequelize: { QueryTypes: {} }, '../../database': {},
  '../AIProviderService/AIProviderService': { ...ai, isRetryableProviderError: e => e.status === 503,
    resolveRuntimeFallbackConfig: async () => ({ provider: 'openai', model: 'fallback-model', apiKey: 'fallback-key' }) },
  '../AiCreditService/AiCreditService': { getCreditInfo: async () => ({ allowed: 100, remaining: 100 }), consumeCredit: async () => { debits++; } },
  '../../utils/logger': { warn: () => {} }
});
const voice = load('services/VoiceAgentService/InternalVoiceAgentService.ts', {
  '../../models/Company': { findByPk: async () => ({ status: true }) },
  '../../models/Prompt': { findOne: async ({ where }) => where.companyId === 154 ? agent : null },
  '../../models/SipCallLog': { findOne: async () => ({}) },
  '../../errors/AppError': AppError, '../../utils/logger': { warn: () => {} }, './VoiceContextService': context,
  '../AiExternalAgentServices/SystemPromptAiService': { runPromptAi: async (company, system, user, temperature, max, cost, options) => {
    await options.beforeAttempt(options.resolved); providerCalls++; if (providerError) throw providerError;
    return JSON.stringify({ text: 'Resposta de teste', handoff: true, crm: { toolName: 'unsafe-test' } });
  } },
  '../AIProviderService/AiSpeechService': { synthesizeSpeech: async () => { audioCalls++; if (audioError) throw audioError; return { audio: Buffer.from('RIFF-test-audio'), contentType: 'audio/wav', resolvedProvider: 'wa_voice_local' }; } }
});
async function rejectsStatus(action, status) { let caught; try { await action(); } catch (e) { caught = e; } assert(caught, 'Expected rejection'); assert.equal(caught.statusCode, status); return caught; }
(async () => {
  const prepared = await context.prepareVoiceRuntime(154, agent, [{ role: 'user', content: 'histórico' }], 'Olá');
  assert(prepared.systemMsg.includes('public-active')); assert(!prepared.systemMsg.includes('private-inactive'));
  assert(prepared.userMsg.includes('histórico')); assert.equal(prepared.runtime.model, 'allam-2-7b');
  assert.equal(prepared.runtime.contextWindow, 4096); assert.equal(prepared.runtime.contextFits, true);
  assert(!JSON.stringify(prepared.runtime).includes(config.apiKey));
  await context.inspectVoiceContext(config, 'curto', 'olá', 100); assert.equal(metadataCalls, 1);
  await context.inspectVoiceContext({ ...config, apiKey: 'another-company-key' }, '', '', 100); assert.equal(metadataCalls, 2);
  metadataFails = true;
  const fallback = await context.inspectVoiceContext({ ...config, apiKey: 'offline-key' }, '', '', 100);
  assert.equal(fallback.contextSource, 'catalog'); assert.equal(fallback.contextWindow, 4096);
  const unknown = await context.inspectVoiceContext({ ...config, model: 'unknown' }, '', '', 100); assert.equal(unknown.contextFits, null);
  await rejectsStatus(() => context.prepareVoiceRuntime(155, agent), 404);
  const input = { tenantId: '154', companyId: 154, agentId: 1, callId: 'isolated-test', transcript: 'Olá', safeMode: true };
  agent.prompt = 'á'.repeat(20000);
  await rejectsStatus(() => voice.executeVoiceTurn(input), 422); assert.equal(providerCalls, 0); assert.equal(audioCalls, 0);
  agent.prompt = 'Responda brevemente';
  const turn = await voice.executeVoiceTurn(input); assert.equal(turn.response, 'Resposta de teste'); assert.equal(Buffer.from(turn.audio, 'base64').toString(), 'RIFF-test-audio'); assert.equal(Object.keys(turn.actions).length, 0);
  await rejectsStatus(() => voice.executeVoiceTurn({ ...input, tenantId: '155' }), 403);
  providerError = { response: { status: 400, data: { error: { message: 'Please reduce the length of the messages or completion. SECRET' } } } };
  const failure = await rejectsStatus(() => voice.executeVoiceTurn(input), 422); assert(!failure.message.includes('SECRET'));
  providerError = null; audioError = { code: 'SPEECH_CHAIN_EXHAUSTED' };
  await rejectsStatus(() => voice.executeVoiceTurn(input), 503);
  assert.equal(context.voiceExecutionError(Error('NO_CREDITS')).statusCode, 402);
  assert.equal(context.voiceExecutionError({ status: 401, message: 'SECRET' }).statusCode, 503);
  assert.equal(context.voiceExecutionError(Error('unexpected SECRET')).statusCode, 502);
  const credited = { ...config, shouldConsumeCredits: true };
  await rejectsStatus(() => promptAi.runPromptAi(154, '', '', 0.3, 100, 1, { resolved: credited, beforeAttempt: async () => { throw new AppError('context', 422); } }), 422);
  assert.equal(completions, 0); assert.equal(debits, 0);
  fallbackEnabled = true;
  const attempts = [];
  const response = await promptAi.runPromptAi(154, '', '', 0.3, 100, 1, { resolved: credited, beforeAttempt: async c => { attempts.push(c.model); } });
  assert.equal(response, 'ok'); assert.equal(attempts.join(','), 'allam-2-7b,fallback-model'); assert.equal(debits, 1);
  assert.equal(await promptAi.runPromptAi(154, '', '', 0.3, 100), 'ok');
  console.log('PASS: context budget, effective model, key-scoped cache, unknown limits, tenant isolation, safe-mode text/audio pipeline and redacted provider errors');
})().catch(error => { console.error(error); process.exitCode = 1; });
