/* Focused lifecycle checks: actual service/controller with isolated provider/DB boundaries. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript');
class AppError { constructor(message, statusCode) { Object.assign(this, { message, statusCode }); } }
function load(file, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src', file), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, URL, Date, require: name => { if (name in mocks) return mocks[name]; throw Error('Unexpected import ' + name); } });
  return module.exports;
}
const wa = { id: 8, companyId: 154, number: '5577999999999', provider: 'wacalls', channel: 'whatsapp_wacalls', status: 'CONNECTED', allowGroup: true };
const self = { id: wa.number + '@s.whatsapp.net', admin: 'admin' };
let participants, events, updates, deniedDirectory = false, failedRemove = false, sockets = 0;
const jid = '120123456789@g.us';
const provider = {
  getSelfJids: () => [], getGroupMetadata: async () => ({ subject: 'Grupo teste', participants: [...participants] }),
  updateGroupSubject: async (_, name) => events.push('rename:' + name),
  revokeInviteLink: async () => events.push('revoke'),
  removeMember: async (_, member) => { events.push('remove'); if (failedRemove) return [{ status: '403' }]; participants = participants.filter(p => p.id !== member); return [{ status: '200' }]; },
  leaveGroup: async () => events.push('leave'), joinGroup: async code => { events.push('join:' + code); return { jid }; }
};
const reset = () => { participants = [self, { id: '5577888888888@s.whatsapp.net', admin: null }]; events = []; updates = []; deniedDirectory = false; failedRemove = false; self.admin = 'admin'; wa.status = 'CONNECTED'; };
const providerTypes = load('services/whatsapp/providers/GroupProviderType.ts', {});
const service = load('services/GroupManagementServices/GroupLifecycleService.ts', {
  '../../errors/AppError': AppError,
  '../../models/Whatsapp': { findOne: async ({ where }) => where.companyId === 154 && where.id === 8 ? wa : null },
  '../../models/GroupDirectory': { findOne: async ({ where }) => !deniedDirectory && where.companyId === 154 && where.whatsappId === 8 && where.groupJid === jid ? { update: async data => updates.push(data) } : null },
  '../../models/GroupCampaignLog': { create: async () => {} }, '../../libs/wbot': { getWbot: () => { sockets++; return {}; } },
  '../whatsapp/providers/GroupProviderType': providerTypes,
  '../whatsapp/providers/ProviderFactory': { ProviderFactory: { createProvider: () => provider } }
});
const controller = load('controllers/GroupLifecycleController.ts', { '../errors/AppError': AppError, '../utils/logger': { warn: () => {} }, '../services/GroupManagementServices/GroupLifecycleService': service });
async function rejectsStatus(action, status) { let caught; try { await action(); } catch (e) { caught = e; } assert(caught, 'Expected rejection'); assert.equal(caught.statusCode, status); }
const change = (action, extra = {}) => service.changeGroupLifecycle(154, 1, 8, jid, action, { confirmationJid: jid, confirmationName: 'Grupo teste', ...extra });
(async () => {
  reset();
  for (const type of ['stable', 'beta', 'baileys', '', null]) {
    wa.provider = type; wa.channel = 'whatsapp';
    assert.equal(providerTypes.groupProviderType(wa), 'baileys');
    await change('rename', { subject: 'Baileys compatível' });
  }
  assert.equal(sockets, 5);
  for (const [channel, type] of [['whatsapp_wacalls', 'wacalls'], ['whatsapp_whatsmeow', 'whatsmeow']]) {
    wa.provider = 'stable'; wa.channel = channel;
    assert.equal(providerTypes.groupProviderType(wa), type);
    await change('rename', { subject: 'API compatível' });
  }
  assert.equal(sockets, 5, 'HTTP channels never request a Baileys socket');
  wa.provider = 'unknown'; wa.channel = 'whatsapp'; await rejectsStatus(() => change('leave'), 422);
  wa.provider = 'baileys'; wa.channel = 'instagram'; await rejectsStatus(() => change('leave'), 422);
  wa.provider = 'wacalls'; wa.channel = 'whatsapp_wacalls'; reset();
  const link = 'https://chat.whatsapp.com/' + 'A'.repeat(22);
  assert.equal(service.inviteCode(link + '?mode=ac_t'), 'A'.repeat(22));
  for (const invalid of ['http://chat.whatsapp.com/' + 'A'.repeat(22), 'https://evil.example/a', 'https://chat.whatsapp.com.evil/a', 'https://chat.whatsapp.com@evil.example/a', 'https://chat.whatsapp.com/short', 'file:///etc/passwd']) await rejectsStatus(async () => service.inviteCode(invalid), 400);
  await service.joinGroupLifecycle(154, 1, 8, link); assert.equal(events[0], 'join:' + 'A'.repeat(22));
  await rejectsStatus(() => service.joinGroupLifecycle(155, 1, 8, link), 404);
  await change('rename', { subject: ' Nome novo ' }); assert.equal(events.at(-1), 'rename:Nome novo'); assert.equal(updates.at(-1).subject, 'Nome novo');
  await rejectsStatus(() => change('rename', { subject: ' '.repeat(3) }), 400);
  deniedDirectory = true; await rejectsStatus(() => change('leave'), 404); deniedDirectory = false;
  self.admin = null; await rejectsStatus(() => change('close'), 403); await rejectsStatus(() => change('rename', { subject: 'Novo' }), 403);
  await change('leave'); assert.equal(events.at(-1), 'leave'); assert.equal(updates.at(-1).isActive, false);
  reset(); await rejectsStatus(() => change('close', { confirmationName: 'wrong' }), 400); assert.equal(events.length, 0);
  await rejectsStatus(() => change('leave', { confirmationJid: 'wrong' }), 400);
  participants[1].admin = 'superadmin'; await rejectsStatus(() => change('close'), 409); assert.equal(events.length, 0);
  reset(); failedRemove = true; await rejectsStatus(() => change('close'), 409); assert(!events.includes('leave')); assert.equal(updates.length, 0);
  reset(); await change('close'); assert.equal(events.join(','), 'revoke,remove,leave'); assert.equal(updates.at(-1).isActive, false);
  assert.equal(service.confirmationName('  Grupo\u00a0 William 1  '), 'Grupo William 1');
  assert.equal(service.confirmationName('Cafe\u0301'), service.confirmationName('Café'));
  reset(); await change('close', { confirmationName: '  Grupo  teste  ' }); assert.equal(events.at(-1), 'leave');
  reset(); wa.status = 'DISCONNECTED'; await rejectsStatus(() => change('leave'), 409);
  reset(); await rejectsStatus(() => controller.close({ user: { companyId: 154, id: 1, profile: 'user' }, body: {}, params: { jid } }, { json: () => {} }), 403); assert.equal(events.length, 0);
  console.log('PASS: lifecycle rename/join/leave/close, admin and tenant isolation, strict invites, confirmations, creator protection and partial-removal safety');
})().catch(error => { console.error(error); process.exitCode = 1; });
