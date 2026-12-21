const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const helper = fs.readFileSync(path.join(root, 'src/utils/authSessionIdentity.js'), 'utf8').replace(/export /g, '');
const context = { atob, console };
vm.createContext(context);
vm.runInContext(helper, context);
const token = (id, companyId, stamp = 1) => `header.${Buffer.from(JSON.stringify({ id, companyId, stamp })).toString('base64url')}.signature`;
const user = { id: 7, companyId: 158 };
assert.equal(context.sessionChanged(user, token(7, 158)), false);
assert.equal(context.sessionChanged(user, token(7, 158, 2)), false, 'same identity token renewal');
assert.equal(context.sessionChanged(user, JSON.stringify(token(7, 158))), false, 'legacy token encoding');
assert.equal(context.sessionChanged(user, token(8, 158)), true, 'another user');
assert.equal(context.sessionChanged(user, token(7, 156)), true, 'another tenant');
assert.equal(context.sessionChanged(user, null), true, 'cross-tab logout');
assert.equal(context.sessionChanged({}, null), false, 'unauthenticated boot');
assert.equal(context.tokenIdentity('invalid'), null);

let connections = 0;
let disconnects = 0;
let timers = 0;
const sockets = [];
let socketToken = token(7, 158);
const source = fs.readFileSync(path.join(root, 'src/services/SocketWorker.js'), 'utf8')
  .replace(/^import .*;?\r?\n/gm, '').replace('export default instance;', 'globalThis.createWorker = instance;');
const workerContext = {
  console: { log() {} }, localStorage: { getItem: () => socketToken }, getBackendUrl: () => 'https://example.test',
  setTimeout: () => ++timers, clearTimeout() {},
  io: (url) => { connections++; const handlers = {}; const socket = { url, io: { opts: {}, on(event, cb) { handlers[event] = cb; }, off(event) { delete handlers[event]; } }, handlers, on() {}, off() {}, emit() {}, removeAllListeners() {}, disconnect() { disconnects++; } }; sockets.push(socket); return socket; }
};
vm.createContext(workerContext);
vm.runInContext(source, workerContext);
const first = workerContext.createWorker(158, 7);
socketToken = token(7, 158, 2);
sockets[0].handlers.reconnect_attempt();
assert.equal(sockets[0].io.opts.query.token, socketToken, 'manager reconnect uses renewed token');
assert.equal(sockets[0].query.token, socketToken, 'v2 namespace query also renewed');
first.disconnect();
assert.equal(sockets[0].handlers.reconnect_attempt, undefined, 'no lingering manager listener');
first.on('late', () => {});
first.off('late', () => {});
first.emit('late', {});
first.reconnectAfterDelay();
assert.equal(connections, 1, 'disposed worker cannot reconnect through stale handlers');
assert.equal(timers, 0, 'manual teardown cannot schedule reconnect');
const next = workerContext.createWorker(156, 8);
assert.notEqual(next, first, 'next identity gets a new singleton');
assert.equal(sockets[1].url, 'https://example.test/156');
assert.equal(disconnects, 1);
console.log('auth identity and socket teardown: passed');
