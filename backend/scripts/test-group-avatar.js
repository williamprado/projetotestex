/* Actual avatar service with isolated DB/provider boundaries; no network. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript');
class AppError { constructor(message, statusCode) { Object.assign(this, { message, statusCode }); } }
let now = 1000000, calls = 0, socketCalls = 0, active = 0, maximum = 0, blocked = false, offline = false;
let url = 'https://pps.whatsapp.net/group.jpg', hold = false;
const releases = [];
function load(name, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src', name), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  class Clock extends Date { static now() { return now; } }
  vm.runInNewContext(code, { module, exports: module.exports, URL, Date: Clock, require: id => { if (id in mocks) return mocks[id]; throw Error('Unexpected dependency ' + id); } });
  return module.exports;
}
const types = load('services/whatsapp/providers/GroupProviderType.ts', {});
const service = load('services/GroupManagementServices/GroupAvatarService.ts', {
  '../../errors/AppError': AppError,
  '../../models/Whatsapp': { findOne: async ({ where }) => where.companyId === 1 && where.id === 8 ? { id: 8, companyId: 1, provider: 'beta', channel: 'whatsapp', status: offline ? 'DISCONNECTED' : 'CONNECTED', allowGroup: !blocked } : null },
  '../../models/GroupDirectory': { findOne: async ({ where }) => where.companyId === 1 && where.whatsappId === 8 && where.isActive === true ? { id: 12 } : null },
  '../../libs/wbot': { getWbot: () => { socketCalls++; return {}; } },
  '../whatsapp/providers/GroupProviderType': types,
  '../whatsapp/providers/ProviderFactory': { ProviderFactory: { createProvider: () => ({ getGroupPictureUrl: async () => {
    calls++; active++; maximum = Math.max(maximum, active);
    if (hold) await new Promise(resolve => releases.push(resolve));
    active--; return url;
  } }) } }
});
async function rejectsStatus(fn, status) { let error; try { await fn(); } catch (e) { error = e; } assert(error); assert.equal(error.statusCode, status); }
const get = (jid = '120123@g.us', force = false) => service.getGroupAvatar(1, 8, jid, force);
(async () => {
  for (const bad of ['javascript:alert(1)', 'https://localhost/a', 'https://whatsapp.net.evil.test/a', 'http://pps.whatsapp.net/a', 'https://user:pass@pps.whatsapp.net/a', 'https://pps.whatsapp.net:444/a']) assert.equal(service.safeGroupPhotoUrl(bad), null);
  assert.equal(service.safeGroupPhotoUrl(url), url);
  const pair = await Promise.all([get(), get()]); assert.equal(pair[0], url); assert.equal(calls, 1, 'deduplicate source reads');
  await get(); assert.equal(calls, 1, 'positive cache');
  blocked = true; await rejectsStatus(() => get(), 404); assert.equal(calls, 1, 'permissions precede cache'); blocked = false;
  await rejectsStatus(() => service.getGroupAvatar(2, 8, '120123@g.us'), 404);
  await rejectsStatus(() => service.getGroupAvatar(1, 9, '120123@g.us'), 404);
  await rejectsStatus(() => get('../../bad'), 400);
  url = 'https://pps.whatsapp.net/new.jpg'; await get(undefined, true); assert.equal(calls, 2, 'manual refresh bypasses positive cache');
  await get(undefined, true); assert.equal(calls, 2, 'refresh cooldown');
  now += 15001; await get(undefined, true); assert.equal(calls, 3);
  service.invalidateGroupAvatar(1, 8, '120123@g.us'); await get(); assert.equal(calls, 4, 'photo upload invalidates cache');
  url = null; await get('120124@g.us'); const negative = calls; await get('120124@g.us'); assert.equal(calls, negative);
  now += 60001; await get('120124@g.us'); assert.equal(calls, negative + 1, 'negative entry expires');
  offline = true; await get('120125@g.us'); assert.equal(calls, negative + 1); offline = false;
  hold = true;
  const beforeRefresh = calls;
  const initial = get('120126@g.us');
  await new Promise(resolve => setImmediate(resolve));
  const manual = get('120126@g.us', true), simultaneous = get('120126@g.us', true);
  for (let i = 0; i < 10; i++) { await new Promise(resolve => setImmediate(resolve)); while (releases.length) releases.shift()(); }
  await Promise.all([initial, manual, simultaneous]);
  assert.equal(calls - beforeRefresh, 2, 'manual refresh awaits initial lookup and performs one fresh shared lookup');
  const jobs = Array.from({ length: 8 }, (_, i) => get(`1202${i}@g.us`));
  for (let i = 0; i < 30; i++) { await new Promise(resolve => setImmediate(resolve)); while (releases.length) releases.shift()(); }
  await Promise.all(jobs); assert(maximum <= 2, 'source concurrency bounded at two');
  assert(socketCalls > 0, 'legacy beta resolves through socket provider');
  console.log('PASS group avatars: tenant/connection authorization before cache, safe CDN URLs, dedup, expiry, refresh/cooldown, upload invalidation and bounded source concurrency');
})().catch(e => { console.error(e); process.exitCode = 1; });
