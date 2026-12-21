const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript');
const routes = [], auth = () => {}, calls = {};
const support = {
  adminUser: async () => ({ super: true }),
  select: async (sql, replacements) => { calls.query = { sql, replacements }; return [{ id: 2, companyId: 1, internalGlobal: true }]; },
  saveChannel: async (...args) => { calls.save = args; return {}; },
  limit: async () => {}, createSession: async (...args) => { calls.session = args; return { token: 'secret' }; }
};
support.channelById = async (id, companyId) => { calls.channel = { id, companyId }; if (Number(id) !== 2 || companyId !== 3) throw Error('not found'); return { id: 2, whatsappId: 8 }; };
support.hostedSupportCompany = async origin => origin === 'https://tenant.example' ? 3 : null;
support.internalRequestOrigin = async req => req.headers?.origin || 'https://app.example';
support.isProductSupportOrigin = origin => origin === 'https://app.example';
const model = { findAll: async options => { calls.resources = options; return [{ id: 4, name: 'Agent' }]; } };
const dependencies = {
  express: { Router: () => Object.fromEntries(['get', 'post', 'put', 'delete'].map(method => [method, (path, ...handlers) => routes.push({ method, path, handlers })])) },
  '../middleware/isAuth': auth,
  '../models/User': { findOne: async () => ({ id: 7, name: 'Pessoa', companyId: 3 }) },
  '../models/Prompt': model, '../models/Queue': model,
  '../models/Whatsapp': { update: async (values, options) => { calls.disconnect = { values, options }; } },
  '../database': { transaction: async callback => callback('transaction-marker'), query: async (sql, options) => { calls.deleted = { sql, options }; } },
  '../errors/AppError': class extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } },
  '../services/SupportChannelServices/SupportChannelService': support,
  '../services/SupportChannelServices/SupportChannelLifecycle': {removeSupportChannel:async input=>{calls.remove=input;}},
  '../services/PromptServices/CreatePromptService': async input => { calls.agent = input; return { id: 5, name: input.name, apiKey: 'never-return' }; }
};
process.env.FRONTEND_URL='https://app.example';
const moduleScope = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/routes/supportChannelRoutes.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText,
  { module: moduleScope, exports: moduleScope.exports, process, URL, require(id) { if (id in dependencies) return dependencies[id]; throw Error(id); } });
const response = { status() { return this; }, sendStatus(status) { this.code = status; return this; }, json(data) { this.data = data; return this; } };
const req = { user: { id: 7, companyId: 3 }, body: { name: 'Agente', prompt: 'Ajude', companyId: 99, apiKey: 'forged', toolsEnabled: ['delete_everything'] }, params: { id: 2 } };
async function run(method, path) { const route = routes.find(r => r.method === method && r.path === path); assert(route); assert.equal(route.handlers[0], auth, 'management route must authenticate'); await route.handlers.at(-1)(req, response); }
(async () => {
  await run('post', '/support-channels/agents');
  assert.equal(calls.agent.companyId, 3); assert.equal(calls.agent.apiKey, undefined); assert.equal(calls.agent.aiUsageMode, 'system'); assert.equal(calls.agent.toolsEnabled.length, 0); assert.equal(response.data.apiKey, undefined);
  await run('get', '/support-channels/resources');
  assert.equal(calls.resources.where.companyId, 3); assert.equal(calls.resources.attributes.join(','), 'id,name');
  await run('get', '/support-channels/available');
  assert(calls.query.sql.includes('"publicId"'), 'available channels expose the public identifier to match active session theme');
  assert(calls.query.sql.includes('"internalGlobal"=true') && calls.query.sql.includes('enabled=true'), 'theme metadata remains limited to published enabled support channels');
  await run('post', '/support-channels'); assert.equal(calls.save[0], 3); assert.equal(calls.save[3], true, 'validated super administrator can publish global support');
  await run('delete', '/support-channels/:id');
  assert.equal(response.code, 204);
  assert.deepEqual(calls.remove,{companyId:3,userId:7,id:2},'route delegates tenant+actor to the shared history-safe lifecycle');
  await run('post', '/support-channels/:id/internal-session');
  assert(calls.query.sql.includes('"internalGlobal"=true'), 'cross-company internal support must be explicitly published');
  assert.equal(calls.query.replacements.companyId, 3); assert.equal(calls.session[0].companyId, 1); assert.equal(calls.session[3].companyId, 3); assert.equal(calls.session[3].id, 7); assert.equal(calls.session[1], 'Pessoa');
  const discovery = routes.find(route => route.path === '/support-widget/default');
  assert.equal(discovery.handlers.length, 1, 'Public discovery works without login');
  await discovery.handlers[0]({ headers: { origin: 'https://tenant.example' }, query: { companyId: 99 }, ip: 'test' }, response);
  assert.equal(calls.query.replacements.companyId, 3, 'Discovery ignores visitor-supplied tenant ID');
  assert(calls.query.sql.includes('u.super=true') && calls.query.sql.includes('"internalGlobal"=true'),'discovery exposes only published central superadmin support');
  assert(calls.query.sql.includes('SELECT id,name,"publicId","widgetConfig"'), 'Discovery projects only public channel metadata');
  await discovery.handlers[0]({ headers: { origin: 'https://unknown.example' }, query: {}, ip: 'test' }, response);
  assert.equal(response.data.length, 0, 'Unknown sites never inherit another tenant support');
  const index = fs.readFileSync(path.join(__dirname,'../src/routes/index.ts'),'utf8');
  assert(index.indexOf('routes.use(supportChannelRoutes)') < index.indexOf('routes.use(userRoutes)'), 'opaque support sessions must resolve before legacy router-wide JWT middleware');
  console.log('PASS support routes: authenticated management, safe agent projection, fixed tenant/tools/global mode and trusted internal identity');
})().catch(error => { console.error(error); process.exitCode = 1; });
