const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const helper = fs.readFileSync(path.join(root, 'src/utils/authSessionIdentity.js'), 'utf8').replace(/export /g, '');
const hook = fs.readFileSync(path.join(root, 'src/hooks/useAuth.js/index.js'), 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export default useAuth;', 'globalThis.useAuth = useAuth;');
const token = (id, companyId, nonce = 1) => `header.${Buffer.from(JSON.stringify({ id, companyId, nonce })).toString('base64url')}.signature`;
const originalUser = { id: 7, companyId: 158, company: { id: 158 } };
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  const values = new Map([['token', token(7, 158)]]), effects = [], state = [], requests = [];
  let index = 0, reloads = 0, responseError;
  const api = config => { requests.push(config); return Promise.resolve({ data: { ok: true } }); };
  api.defaults = { headers: {} };
  api.interceptors = {
    request: { use(callback) { api.request = callback; }, eject() {} },
    response: { use(_, callback) { responseError = callback; }, eject() {} }
  };
  api.post = () => Promise.resolve({ data: { token: token(7, 158, 2), user: originalUser } });
  api.delete = () => Promise.resolve();
  const context = {
    console, atob, Promise, localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) },
    useState(initial) { const slot = index++; state[slot] = slot === 2 ? originalUser : typeof initial === 'function' ? initial() : initial; return [state[slot], next => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }]; },
    useRef: current => ({ current }), useCallback: callback => callback, useEffect: effect => effects.push(effect),
    useHistory: () => ({ replace() {}, push() {} }), api,
    window: { location: { pathname: '/financeiro', reload() { reloads++; } }, addEventListener() {}, removeEventListener() {} },
    toastError() {}, toast: { success() {}, warn() {} }
  };
  vm.createContext(context); vm.runInContext(helper + '\n' + hook, context);
  const auth = context.useAuth(); effects[0](); effects[1]();
  return { auth, api, state, values, requests, effects, context, error: error => responseError(error), reloads: () => reloads };
}
const unauthorized = () => ({ config: { url: '/protected', headers: {} }, response: { status: 401 } });
(async () => {
  const normal = harness(); await normal.error(unauthorized()); await flush();
  assert.equal(normal.values.get('token'), token(7, 158, 2));
  assert.equal(normal.state[2].companyId, 158); assert.equal(normal.reloads(), 0);
  assert.equal(normal.requests.length, 1, 'protected request retried once');

  const malformed = harness();
  let finish;
  malformed.api.post = () => new Promise(resolve => { finish = resolve; });
  const first = malformed.error(unauthorized()); const queued = malformed.error(unauthorized());
  finish({ data: null });
  const failed = await Promise.allSettled([first, queued]); await flush();
  assert(failed.every(result => result.status === 'rejected'), 'invalid refresh rejects all waiters');
  assert.equal(malformed.values.has('token'), false, 'invalid refresh clears obsolete session');
  for (const data of [{}, { token: {}, user: originalUser }, { token: token(7, 158), user: { id: '', companyId: 158 } }]) {
    const bad = harness(); bad.api.post = () => Promise.resolve({ data });
    await assert.rejects(bad.error(unauthorized()), /inválida/); await flush();
  }

  const logout = harness(); let finishLogout;
  logout.api.delete = () => new Promise(resolve => { finishLogout = resolve; });
  const pendingLogout = logout.auth.handleLogout();
  const otherToken = token(8, 156); logout.values.set('token', otherToken); finishLogout(); await pendingLogout;
  assert.equal(logout.values.get('token'), otherToken, 'late logout must preserve newer login');
  assert.equal(logout.state[2].id, 7, 'do not install/clear identity before hard reload');
  assert.equal(logout.reloads(), 1);
  console.log('auth hook interceptors: renewal, invalid refresh queue and cross-tab logout passed (mocked React/API)');
})().catch(error => { console.error(error); process.exitCode = 1; });
