/* Small sequential blocks. No real DB, Redis, provider, network or migrations. */
const assert = require("assert"), fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm");
const { EventEmitter } = require("events");
const ts = require("../node_modules/typescript");
const root = path.resolve(__dirname, "../src");
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
function load(relative, mocks = {}) {
  const file = path.join(root, relative);
  const result = ts.transpileModule(fs.readFileSync(file, "utf8"), { fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true, experimentalDecorators: true } });
  assert.equal(result.diagnostics.filter(d => d.category === 1).length, 0, relative);
  const mod = { exports: {} };
  vm.runInNewContext(result.outputText, { module: mod, exports: mod.exports, Buffer, URL, process, console, setTimeout, clearTimeout,
    require: id => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : id.endsWith("AppError") ? AppError : require(id) });
  return mod.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const names = ["get_crm_context", "move_crm_stage", "format_message", "execute_command", "like_message"];
const policy = load("services/PromptToolSettingService/ToolPolicy.ts", { "../IntegrationsServices/AiToolCatalog": { AI_TOOL_CATALOG: names.map(name => ({ name })) } });
async function policies() {
  assert.deepEqual(plain(policy.resolveToolSelection("explicit", [], ["move_crm_stage"])), []);
  assert.deepEqual(plain(policy.resolveToolSelection("inherit", ["move_crm_stage"], ["get_crm_context"])), ["get_crm_context"]);
  assert.deepEqual(plain(policy.resolveToolSelection("inherit", [], [])), []);
  assert.equal(policy.resolveToolSelection(undefined, [], []), null);
  assert(policy.resolveToolSelection(undefined, ["get_crm_context"], []).includes("execute_command"));
  assert.deepEqual(plain(policy.resolveToolSelection(undefined, [], [], "voice")), []);
  assert.deepEqual(plain(policy.resolveToolSelection("bad", ["move_crm_stage"], [])), []);
  assert.deepEqual(plain(policy.policyConfig({}, { toolPermissionMode: "explicit" })), { toolPermissionMode: "explicit" });
  assert.deepEqual(plain(policy.policyConfig({}, {})), {});
  assert.equal(policy.policyConfig({}, {}, true).toolPermissionMode, "explicit");
  assert.throws(() => policy.policyConfig({ toolPermissionMode: "legacy" }));
  assert.throws(() => policy.validateToolSelection(["unknown"]));
  let config = { toolPermissionMode: "explicit" };
  const resolve = load("services/PromptToolSettingService/ListPromptToolSettingsService.ts", {
    "./ToolPolicy": policy,
    "../../models/Prompt": { findOne: async ({ where }) => where.companyId === 1 && where.id === 8 ? { config } : null },
    "../../models/PromptToolSetting": { findAll: async ({ where }) => where.promptId == null ? [{ toolName: "move_crm_stage" }] : [] }
  }).default;
  assert.deepEqual(plain(await resolve({ companyId: 1, promptId: 8 })), []);
  config = { toolPermissionMode: "inherit" };
  assert.deepEqual(plain(await resolve({ companyId: 1, promptId: 8 })), ["move_crm_stage"]);
  await assert.rejects(() => resolve({ companyId: 2, promptId: 8 }));
  await assert.rejects(() => resolve({ companyId: 0 }));
  config = { toolPermissionMode: "explicit" }; // revocation is read afresh, not cached.
  assert.deepEqual(plain(await resolve({ companyId: 1, promptId: 8 })), []);
}
async function atomicSave() {
  let rows = [{ toolName: "get_crm_context" }], fail = false;
  let config = { toolPermissionMode: "inherit" };
  const tx = { LOCK: { UPDATE: "UPDATE" } };
  const sequelize = { transaction: async callback => { const before = plain(rows), beforeConfig = plain(config); try { return await callback(tx); } catch (e) { rows = before; config = beforeConfig; throw e; } } };
  const save = load("services/PromptToolSettingService/SavePromptToolSettingsService.ts", {
    "./ToolPolicy": policy, "sequelize": {}, "../../database": sequelize,
    "../../models/Prompt": { findOne: async opts => { assert.equal(opts.transaction, tx); assert.equal(opts.lock, "UPDATE"); return opts.where.companyId === 1 ? { id: 8, config, update: async (value, options) => { assert.equal(options.transaction, tx); config = value.config; } } : null; } },
    "../../models/PromptToolSetting": {
      destroy: async opts => { assert.equal(opts.transaction, tx); rows = []; },
      bulkCreate: async (data, opts) => { assert.equal(opts.transaction, tx); if (fail) throw Error("fixture"); rows = plain(data); }
    }
  }).default;
  fail = true;
  await assert.rejects(() => save({ companyId: 1, promptId: 8, toolsEnabled: ["move_crm_stage"], permissionMode: "explicit" }));
  assert.equal(rows[0].toolName, "get_crm_context");
  assert.equal(config.toolPermissionMode, "inherit");
  await assert.rejects(() => save({ companyId: 2, promptId: 8, toolsEnabled: [] }));
  assert.equal(rows[0].toolName, "get_crm_context");
  fail = false; await save({ companyId: 1, promptId: 8, toolsEnabled: [], permissionMode: "explicit" }); assert.equal(rows.length, 0);
  assert.equal(config.toolPermissionMode, "explicit");
}
async function files() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-ai-path-test-"));
  try {
    fs.mkdirSync(path.join(dir, "company1")); fs.mkdirSync(path.join(dir, "company2"));
    fs.writeFileSync(path.join(dir, "company1/own.txt"), "A"); fs.writeFileSync(path.join(dir, "company2/secret.txt"), "B");
    const resolve = load("helpers/companyKnowledgePath.ts").companyKnowledgePath;
    assert.equal(resolve(dir, "own.txt", 1), fs.realpathSync(path.join(dir, "company1/own.txt")));
    assert.equal(resolve(dir, "public/company1/own.txt", 1), fs.realpathSync(path.join(dir, "company1/own.txt")));
    for (const input of ["../company2/secret.txt", "company2/secret.txt", "..\\company2\\secret.txt", "C:/elsewhere", "own.txt\0"]) assert.equal(resolve(dir, input, 1), null);
    assert.equal(resolve(dir, "own.txt"), null);
    fs.symlinkSync(path.join(dir, "company2"), path.join(dir, "company1/escape"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(resolve(dir, "escape/secret.txt", 1), null);
    fs.symlinkSync(path.join(dir, "company2"), path.join(dir, "company3"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(resolve(dir, "secret.txt", 3), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function network() {
  const safe = load("helpers/isSafeWebhookUrl.ts");
  let addresses = ["93.184.216.34"], responses = [], requests = 0;
  const transport = { request: (url, options, callback) => {
    requests++; let request = new EventEmitter(); request.destroy = err => { if (err) request.emit("error", err); request.emit("close"); };
    options.lookup(url.hostname, {}, (_err, ip, family) => { assert.equal(ip, "93.184.216.34"); assert.equal(family, 4); });
    request.end = () => setImmediate(() => { const fixture = responses.shift() || {}; const response = new EventEmitter(); response.statusCode = fixture.status || 200; response.headers = fixture.headers || {}; response.destroy = () => {}; callback(response); response.emit("data", Buffer.from(fixture.body || "ok")); response.emit("end"); request.emit("close"); });
    return request;
  } };
  const api = load("helpers/publicKnowledgeRequest.ts", { "dns/promises": { lookup: async () => addresses.map(address => ({ address, family: 4 })) }, "http": transport, "https": transport, "./isSafeWebhookUrl": safe });
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.2", "100.64.0.1", "198.18.0.1", "::ffff:127.0.0.1", "224.0.0.1"]) assert.equal(api.publicAddress(ip), false);
  addresses = ["127.0.0.1"]; await assert.rejects(() => api.fetchPublicKnowledge("https://example.com")); assert.equal(requests, 0);
  addresses = ["93.184.216.34", "10.0.0.1"]; await assert.rejects(() => api.fetchPublicKnowledge("https://example.com")); assert.equal(requests, 0);
  addresses = ["93.184.216.34"];
  await assert.rejects(() => api.fetchPublicKnowledge("https://user:pass@example.com"));
  await assert.rejects(() => api.fetchPublicKnowledge("https://example.com:8443"));
  assert.equal((await api.fetchPublicKnowledge("https://example.com")).toString(), "ok");
  responses = [{ status: 302, headers: { location: "http://127.0.0.1/private" } }];
  await assert.rejects(() => api.fetchPublicKnowledge("https://example.com"));
  responses = [{ status: 302, headers: { location: "http://[invalid" } }];
  await assert.rejects(() => api.fetchPublicKnowledge("https://example.com"));
  responses = [{ body: "a".repeat(100) }]; await assert.rejects(() => api.fetchPublicKnowledge("https://example.com", 10));
}
async function authorization() {
  const guard = load("middleware/requireAgentManager.ts").default;
  assert.throws(() => guard({ user: { profile: "user", super: true } }, {}, () => {}));
  let next = 0; guard({ user: { profile: "admin" } }, {}, () => next++); assert.equal(next, 1);
  const user = { profile: "user", queues: [{ id: 5 }], allTicket: "disable", allHistoric: "disabled", allUserChat: "disabled", allowGroup: false };
  let ticket = { userId: 3, queueId: 5, status: "open", isGroup: false };
  const join = load("services/TicketServices/CanJoinTicketRoomService.ts", {
    "../../models/User": { findOne: async opts => opts.where.companyId === 1 ? user : null },
    "../../models/Ticket": { findOne: async opts => opts.where.companyId === 1 ? ticket : null }, "../../models/Queue": {}
  }).default;
  assert.equal(await join(1, 3, "10"), true); assert.equal(await join(2, 3, "10"), false);
  assert.equal(await join(1, 3, "../10"), false);
  ticket = { ...ticket, userId: 4 }; assert.equal(await join(1, 3, "10"), false);
  ticket = { ...ticket, userId: 3, queueId: 8 }; assert.equal(await join(1, 3, "10"), false);
  let currentUser = { profile: "user", companyId: 1, super: false };
  const authenticate = load("middleware/isAuth.ts", {
    "../services/SaasBillingService/CompanyBillingState": { companyAccessDate: () => null },
    "jsonwebtoken": { verify: () => ({ id: "3", profile: "admin", companyId: 1 }) },
    "../config/auth": { secret: "fixture" }, "../models/User": { findByPk: async () => currentUser },
    "../helpers/updateUser": { updateUser: () => {} }, "../context": { runWithContext: (_ctx, callback) => callback() },
    "moment": require("../node_modules/moment"), "../models/Company": { findByPk: async () => ({ billing_cycle: "unlimited" }) }
  }).default;
  const request = { headers: { authorization: "Bearer fixture" } };
  await authenticate(request, {}, () => {}); assert.equal(request.user.profile, "user");
  assert.throws(() => guard(request, {}, () => {})); // Token still says admin; DB role wins.
  currentUser = { ...currentUser, companyId: 2 };
  await assert.rejects(() => authenticate(request, {}, () => {}));
}
async function credits() {
  const moment = require("../node_modules/moment");
  let company = { planId: 9, aiCreditsLastReset: moment().format("YYYY-MM-DD"), aiCreditsUsed: 0, aiCreditsPurchased: 1 };
  company.update = async (data, opts) => { assert(opts.transaction); Object.assign(company, data); };
  let queue = Promise.resolve(); const tx = { LOCK: { UPDATE: "UPDATE" } };
  const database = { transaction: callback => { const run = queue.then(() => callback(tx)); queue = run.catch(() => {}); return run; } };
  const locked = load("services/AiCreditService/LockedCreditService.ts", {
    "../../models/Company": { sequelize: database, findByPk: async (id, opts) => { assert.equal(opts.lock, "UPDATE"); return id === 1 ? company : null; } },
    "../../models/Plan": { findByPk: async () => ({ aiDailyCredits: 1 }) }, "moment": moment
  }).lockedCredits;
  const results = await Promise.allSettled([locked(1, 1), locked(1, 1), locked(1, 1)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 2);
  assert.equal(company.aiCreditsUsed, 1); assert.equal(company.aiCreditsPurchased, 0);
  await assert.rejects(() => locked(1, NaN)); await assert.rejects(() => locked(2, 1));
  company.aiCreditsLastReset = "2000-01-01";
  assert.equal((await locked(1)).used, 0);
}
async function rag() {
  let debits = 0, fail = false; const logs = [], queries = [];
  class OpenAI { constructor(options) { assert.equal(options.maxRetries, 0); this.embeddings = { create: async () => { if (fail) throw Error("SECRET PROVIDER MESSAGE"); return { data: [{ embedding: Array(1536).fill(0.1) }] }; } }; } }
  const service = load("services/AiExternalRagServices/AiExternalRagServices.ts", {
    "openai": OpenAI, "sequelize": { QueryTypes: { SELECT: "select" } },
    "../../database": { query: async (sql, options) => { queries.push({ sql, ...options }); return [{ id: 4 }]; } },
    "../AIProviderService/AIProviderService": { resolveAIProviderConfig: async () => ({ provider: "openai", apiKey: "fixture", usageMode: "system", shouldConsumeCredits: true }), registerAIUsage: async data => logs.push(data) },
    "../AiCreditService/AiCreditService": { consumeCredit: async id => { assert.equal(id, 1); debits++; } },
    "../../helpers/extractPdfText": { extractPdfText: async () => ({ text: "", numpages: 0 }) }, "tesseract.js": {}, "jimp": {}
  });
  await service.createRagDocument({ companyId: 1, base: "suporte", content: "fictional content", metadata: { company_id: 2 } });
  assert.equal(debits, 1); assert.equal(logs[0].creditsConsumed, 1);
  assert.equal(queries[0].replacements.companyId, 1); assert.equal(JSON.parse(queries[0].replacements.metadata).company_id, 1);
  await assert.rejects(() => service.searchRagDocuments({ companyId: 1, base: "suporte", query: "x", matchCount: 10000 }));
  await assert.rejects(() => service.createRagDocument({ companyId: 0, base: "suporte", content: "x" }));
  assert.equal(debits, 1);
  fail = true;
  await assert.rejects(() => service.searchRagDocuments({ companyId: 1, base: "suporte", query: "fiction" }), error => !error.message.includes("SECRET"));
  assert.equal(debits, 2); assert.equal(logs[1].status, "error"); assert.equal(logs[1].errorCode, "EMBEDDING_FAILED");
  assert(!JSON.stringify(logs).includes("fictional content"));
}
async function executionGuards() {
  const imported = file => Object.fromEntries([...fs.readFileSync(path.join(root, file), "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map(m => [m[1], {}]));
  const logger = { warn() {}, error() {}, info() {} };
  const resolve = { default: async () => [], __esModule: true };
  let effects = 0;
  const file = "services/IntegrationsServices/OpenAiTools.ts";
  const tools = load(file, { ...imported(file), "../../utils/logger": logger,
    "./AiToolGenerators": { buildOpenAiToolDeclarationsFromCatalog: () => [] },
    "./AiCrmTools": { isCrmToolName: () => true, executeCrmTool: async () => { effects++; } },
    "../PromptToolSettingService/ListPromptToolSettingsService": resolve
  });
  const ticket = { id: 9, companyId: 1 }, contact = { id: 4, companyId: 1 };
  let result = await tools.executeOpenAiTool("move_crm_stage", {}, ticket, contact, [], [], []);
  assert.equal(result.success, false); assert.equal(effects, 0);
  result = await tools.executeOpenAiTool("move_crm_stage", {}, ticket, contact, [], [], ["move_crm_stage"], null, null, 8);
  assert.equal(result.success, false); assert.equal(effects, 0); // revoked after model request
  result = await tools.executeOpenAiTool("move_crm_stage", {}, ticket, { companyId: 2 }, [], [], null);
  assert.equal(result.success, false); assert.equal(effects, 0);
  const geminiFile = "services/IntegrationsServices/GeminiTools.ts";
  const gemini = load(geminiFile, { ...imported(geminiFile), "./OpenAiTools": tools,
    "./AiToolGenerators": { buildGeminiToolDeclarationsFromCatalog: () => [] } });
  result = await gemini.executeGeminiTool("move_crm_stage", {}, ticket, contact, [], [], ["move_crm_stage"], null, null, 8);
  assert.equal(result.success, false); assert.equal(effects, 0);
  const voiceFile = "services/VoiceAgentService/ExecuteVoiceActionsService.ts";
  const voice = load(voiceFile, { ...imported(voiceFile), "../PromptToolSettingService/ListPromptToolSettingsService": resolve });
  result = await voice.executeVoiceActions(1, 8, { companyId: 1 }, { crm: { toolName: "move_crm_stage" } });
  assert.equal(result.reason, "tool_not_authorized");
  const crmFile = "services/IntegrationsServices/AiCrmTools.ts";
  const crm = load(crmFile, { ...imported(crmFile), "../../utils/logger": logger, "../PromptToolSettingService/ListPromptToolSettingsService": resolve });
  result = await crm.executeCrmTool("move_crm_stage", {}, ticket, contact, 8);
  assert.equal(result.reason, "tool_not_authorized");
}
async function promptUpdates() {
  const transaction = { LOCK: { UPDATE: "UPDATE" } };
  const row = { id: 8, companyId: 1, provider: "openai", model: "fictional", maxMessages: 10,
    voiceKey: "PRIVATE_VOICE_KEY", config: { toolPermissionMode: "explicit" },
    update: async (data, options) => { assert.equal(options.transaction, transaction); Object.assign(row, data); } };
  const update = load("services/PromptServices/UpdatePromptService.ts", {
    "yup": require("../node_modules/yup"), "../../database": { transaction: callback => Promise.resolve(callback(transaction)) },
    "../../models/Prompt": { findOne: async options => { assert.equal(options.where.companyId, 1); return row; } },
    "../../models/Queue": {}, "./ShowPromptService": async () => row,
    "../PromptToolSettingService/ToolPolicy": policy,
    "../PromptToolSettingService/SavePromptToolSettingsService": async options => assert.equal(options.transaction, transaction)
  }).default;
  await update({ companyId: 1, promptId: 8, promptData: { name: "Fixture", prompt: "Fixture prompt", config: {}, voiceKey: "", toolsEnabled: [] } });
  assert.equal(row.voiceKey, "PRIVATE_VOICE_KEY"); assert.equal(row.config.toolPermissionMode, "explicit");
}
(async () => { for (const test of [policies, atomicSave, files, network, authorization, credits, rag, executionGuards, promptUpdates]) { await test(); console.log(`PASS AI security P0: ${test.name}`); } })().catch(error => { console.error(error); process.exitCode = 1; });
