// Executes the real support service with isolated database/provider boundaries.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript'), crypto = require('crypto');
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
let enabled = true, paused = false, aiCalls = 0, aiGate = null, role = 'admin', tenant = 1, isSuper = false;
const claims = new Set(), saved = [], counters = new Map();
let historyQuery, knowledgeInput, resolutionInput, ownerContext, createdContact, createdSession, createTicketArgs;
const ticket = { id: 12, companyId: 1, whatsappId: 4, contactId: 9, channel: 'support', status: 'pending', unreadMessages: 0, userId: null,
  async reload() { return this; }, async update(values) { Object.assign(this, values); return this; } };
const channel = { id: 2, publicId: 'a'.repeat(64), companyId: 1, whatsappId: 4, enabled: true, promptId: 5, allowedOrigins: ['https://site.example'], knowledgeUrls: ['https://docs.example/help'] };
const token = 'b'.repeat(64), session = { id: 'c'.repeat(64), companyId: 1, channelId: 2, ticketId: 12, ticket, origin: 'https://site.example', internal: false };
const db = { async transaction(fn) { return fn({}); }, async query(sql, options = {}) {
  const r = options.replacements || {};
  if (sql.startsWith('INSERT INTO "SupportSessions"')) { createdSession=r; return []; }
  if (sql.startsWith('DELETE FROM "SupportSessions"') || sql.startsWith('DELETE FROM "SupportRateLimits"')) return [];
  if (sql.includes('pg_try_advisory_xact_lock')) return [{ acquired: true }];
  if (sql.startsWith('SELECT * FROM "SupportChannels"')) return r.companyId && r.companyId !== 1 ? [] : enabled ? [channel] : [];
  if (sql.startsWith('SELECT id FROM "SupportChannels"')) return enabled ? [{ id: 2 }] : [];
  if (sql.startsWith('SELECT * FROM "SupportSessions"')) return r.companyId === 1 && r.channelId === 2 && r.tokenHash === hash(token) ? [session] : [];
  if (sql.includes('SupportRateLimits') && sql.startsWith('INSERT')) { const n = (counters.get(r.key) || 0) + 1; counters.set(r.key, n); return [{ count: n }]; }
  if (sql.startsWith('INSERT INTO "SupportMessageClaims"')) { if (claims.has(r.key)) return []; claims.add(r.key); return [{ key: r.key }]; }
  if (sql.startsWith('DELETE FROM "SupportMessageClaims"')) { claims.delete(r.key); return []; }
  if (sql.startsWith('UPDATE "SupportSessions"')) { paused = true; return []; }
  if (sql.includes(' AS paused')) return [{ paused }];
  if (sql.includes(' AS handoff')) return [{ handoff: paused }];
  if (sql.startsWith('SELECT handoff')) return [{ handoff: paused }];
  throw Error('Unexpected SQL: ' + sql);
} };
const mocks = {
  './SupportChannelLifecycle': {notifySupportChannelChange(){}},
  crypto, sequelize: { QueryTypes: { SELECT: 'SELECT' } }, '../../database': db, '../../context': {runWithContext: (context, fn) => {ownerContext=context; return fn();}}, '../../errors/AppError': AppError,
  '../../models/Whatsapp': {findOne:async ({where})=>where.companyId===1?{id:4}:null}, '../../models/Contact': {findOne:async()=>null,create:async values=>{createdContact={id:9,...values,update:async function(values){Object.assign(this,values)}};return createdContact;}}, '../../models/Queue': {}, '../../models/WhatsappQueue': {}, '../../models/Company': {findOne:async ({where})=>where.id===3?{id:3,name:'Empresa cliente'}:null},
  '../../models/User': { findOne: async ({where}) => Number(where.companyId)===tenant && Number(where.id)===7 ? ({ id: 7, companyId: tenant, profile: role, super: isSuper }) : null },
  '../../models/Ticket': { findOne: async ({ where }) => where.companyId === 1 && where.whatsappId === 4 ? ticket : null },
  '../../models/Message': { findOne: async ({ where }) => saved.find(m => m.wid === where.wid), findAll: async options => { historyQuery = options; return saved.slice().reverse(); } },
  '../../models/Prompt': { findOne: async ({ where }) => where.companyId === 1 ? { id: 5, prompt: 'Suporte', maxTokens: 200, aiUsageMode: 'system', knowledgeBase: [{ type: 'text', content: 'Manual' }] } : null },
  '../MessageServices/CreateMessageService': async ({ messageData }) => { const msg = { id: saved.length + 1, ...messageData }; saved.push(msg); return msg; },
  '../TicketServices/FindOrCreateTicketService': async (...args) => {createTicketArgs=args; return ticket;},
  '../TicketServices/ShowTicketService': async () => ticket,
  '../AIProviderService/AIProviderService': { resolveAIProviderConfig: async input => { resolutionInput = input; return { company: { id: 1 } }; } },
  '../KnowledgeBaseService/KnowledgeBaseProcessor': { processKnowledgeBaseItems: async input => { knowledgeInput = input; return []; }, buildKnowledgeBasePromptSection: () => 'Conhecimento' },
  '../AiExternalAgentServices/SystemPromptAiService': { runPromptAi: async () => { aiCalls++; if (aiGate) await aiGate; return 'Resposta'; } },
  '../../libs/socket': { getIO: () => ({ of: () => ({ emit() {} }) }) }
};
mocks['../PublicSiteServices/SiteStore'] = { siteForRequest: async req => {
  const host = new URL(req.headers.origin).hostname;
  if (host === 'app.example') return { company_id: 1 };
  if (host === 'tenant.example') return { company_id: 3 };
  throw new AppError('Unknown site', 404);
} };
const file = path.join(__dirname, '../src/services/SupportChannelServices/SupportChannelService.ts');
const moduleScope = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText,
  { module: moduleScope, exports: moduleScope.exports, URL, process: { env: { DB_POOL_MAX: '4', FRONTEND_URL: 'https://app.example' } }, require(id) { if (id in mocks) return mocks[id]; throw Error('Unexpected import ' + id); } });
const service = moduleScope.exports;
async function rejects(fn, status) { await assert.rejects(fn, error => error.statusCode === status); }
(async () => {
  const internalCreated = await service.createSession(channel,'Pessoa','https://app.example',{id:7,companyId:3,name:'Pessoa'});
  assert.equal(ownerContext.companyId,1,'source customer context replaced only for operator persistence');
  assert.equal(createdContact.companyId,1); assert.equal(createTicketArgs[3],1); assert.equal(createdContact.name,'Pessoa · Empresa cliente #3');
  assert.equal(createdSession.originCompanyId,3); assert.equal(createdSession.originUserId,7); assert.equal(createdSession.companyId,1); assert.equal(internalCreated.token.length,64);
  assert.equal(internalCreated.channel.widgetConfig.title,'Como podemos ajudar?');
  await rejects(() => service.channelById(2, 99), 404);
  await rejects(() => service.originAllowed(channel, 'https://evil.example'), 403);
  assert.equal(await service.originAllowed({ ...channel, allowedOrigins: [] }, 'https://app.example'), 'https://app.example', 'own system origin works without manual embed setup');
  await rejects(() => service.originAllowed({ ...channel, allowedOrigins: [] }, 'https://tenant.example'), 403); assert.equal(await service.originAllowed({...channel,internalGlobal:true,allowedOrigins:[]},'https://tenant.example'),'https://tenant.example');
  assert.equal(await service.hostedSupportCompany('https://tenant.example'), 3);
  assert.equal(await service.hostedSupportCompany('https://app.example:444'), null);
  assert.equal(await service.hostedSupportCompany('https://app.example/path'), null);
  assert.equal(await service.originAllowed({ ...channel, companyId: 3, internalGlobal: true, allowedOrigins: [] }, 'https://app.example'), 'https://app.example', 'explicit global support can serve the product site even when owned by another company');
  await rejects(() => service.originAllowed({ ...channel, companyId: 3, internalGlobal: false, allowedOrigins: [] }, 'https://app.example'), 403);
  assert.equal(await service.internalRequestOrigin({headers:{origin:'https://tenant.example'}}),'https://tenant.example');
  assert.equal(await service.internalRequestOrigin({headers:{referer:'https://tenant.example/dashboard'}}),'https://tenant.example');
  assert.equal(await service.internalRequestOrigin({headers:{}}),'https://app.example');
  await rejects(()=>service.internalRequestOrigin({headers:{origin:'https://evil.example'}}),403);
  await rejects(()=>service.internalRequestOrigin({headers:{referer:'not a URL'}}),400);
  session.internal=true; session.origin='https://tenant.example'; session.originCompanyId=3; session.originUserId=7;
  tenant=3;
  const customAuthenticated=await service.authenticateSession(channel,`Bearer ${token}`,'https://tenant.example');
  assert.equal(customAuthenticated.originCompanyId,3);
  await rejects(()=>service.authenticateSession(channel,`Bearer ${token}`,'https://app.example'),401);
  await rejects(()=>service.authenticateSession(channel,`Bearer ${token}`,'https://evil.example'),401);
  tenant=99; await rejects(()=>service.authenticateSession(channel,`Bearer ${token}`,'https://tenant.example'),401);
  tenant=1; session.internal=false; session.origin='https://site.example';
  const authenticated = await service.authenticateSession(channel, `Bearer ${token}`, session.origin);
  assert.equal(authenticated.ticket.companyId, 1);
  await rejects(() => service.authenticateSession({ ...channel, companyId: 99 }, `Bearer ${token}`, session.origin), 401);
  await rejects(() => service.authenticateSession(channel, `Bearer ${token}`, 'https://evil.example'), 401);
  await rejects(() => service.authenticateSession(channel, 'Bearer invalid', session.origin), 401);
  role = 'user'; await rejects(() => service.adminUser({ user: { id: 7, companyId: 1 } }), 403); role = 'supervisor'; await rejects(() => service.adminUser({ user: { id: 7, companyId: 1 } }),403); role='super'; await rejects(() => service.adminUser({user:{id:7,companyId:1}}),403); isSuper=true; await service.adminUser({user:{id:7,companyId:1}});
  assert.equal(service.validateWidgetConfig({}).accentColor, '#0f766e');
  for (const config of [{accentColor:'red'}, {helpUrl:'javascript:alert(1)'}, {announcements:[{url:'https://user:pass@example.com'}]}, {quickActions:[{id:'<script>'}]}]) await rejects(async()=>service.validateWidgetConfig(config),400);
  await rejects(()=>service.saveChannel(1,{name:'Support'},undefined,false),403);
  await service.limit('test', 1); await rejects(() => service.limit('test', 1), 429);
  await rejects(() => service.receiveMessage(channel, session, 'x'.repeat(8001), 'request01'), 400);
  await Promise.all([service.receiveMessage(channel, session, 'Olá', 'request01'), service.receiveMessage(channel, session, 'Olá', 'request01')]);
  assert.equal(aiCalls, 1, 'retry must not execute AI or debit twice');
  assert.equal(saved.filter(m => !m.fromMe).length, 1);
  assert.equal(resolutionInput.promptId, 5); assert.equal(resolutionInput.companyId, 1); assert.equal(resolutionInput.promptUsageMode, 'system');
  assert.equal(knowledgeInput.length, 2, 'agent knowledge plus channel URLs are processed');
  const publicHistory = await service.history(session);
  assert.equal(historyQuery.where.isPrivate, false); assert.equal(historyQuery.where.isDeleted, false);
  assert.equal(historyQuery.where.companyId, 1); assert.equal(publicHistory[0].wid, undefined); assert.equal(publicHistory[0].contactId, undefined);
  let release; aiGate = new Promise(resolve => { release = resolve; });
  const pending = service.receiveMessage(channel, session, 'Ajuda', 'request02');
  while (aiCalls < 2) await new Promise(resolve => setImmediate(resolve));
  await service.handoff(session); const countBefore = saved.length; release(); await pending;
  assert.equal(saved.length, countBefore, 'no AI delivery after human takeover while model was running');
  aiGate = null;
  await service.sendSupportReply(ticket, 'Atendente aqui', 7);
  assert.equal(paused, true); assert.equal(ticket.lastMessage, 'Atendente aqui');
  enabled = false; await rejects(() => service.sendSupportReply(ticket, 'Não enviar', 7), 409);
  console.log('PASS support service: scoped sessions, origin, RBAC, limits, knowledge/config reuse, concurrent retry claim, private-history projection, takeover race and disabled channel');
})().catch(error => { console.error(error); process.exitCode = 1; });
