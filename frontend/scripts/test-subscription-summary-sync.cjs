const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm"), babel = require("../node_modules/@babel/core");
const root = path.resolve(__dirname, "../src"), cache = new Map();
const states = [], refs = [], effects = [], pendingEffects = [], calls = [], listeners = { window: new Map(), document: new Map(), socket: new Map() };
let stateIndex = 0, refIndex = 0, effectIndex = 0, connected = true, writes = 0;
const react = {
  useState(initial) { const i = stateIndex++; if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial; return [states[i], value => { writes++; states[i] = typeof value === "function" ? value(states[i]) : value; }]; },
  useRef(initial) { const i = refIndex++; return refs[i] || (refs[i] = { current: initial }); },
  useCallback(fn) { return fn; },
  useEffect(fn, deps) { const i = effectIndex++, previous = effects[i]; if (!previous || deps.some((value, n) => value !== previous.deps[n])) pendingEffects.push(() => { previous?.cleanup?.(); effects[i] = { deps, cleanup: fn() }; }); }
};
const surface = name => ({ addEventListener: (event, fn) => listeners[name].set(event, fn), removeEventListener: (event, fn) => { if (listeners[name].get(event) === fn) listeners[name].delete(event); } });
const windowMock = surface("window"), documentMock = { ...surface("document"), visibilityState: "visible" };
const on = (event, fn) => { listeners.socket.set(event, fn); return () => { if (listeners.socket.get(event) === fn) listeners.socket.delete(event); }; };
const api = { get: url => new Promise((resolve, reject) => calls.push({ url, resolve, reject })) };
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} }; cache.set(file, mod);
  const compiled = babel.transformSync(fs.readFileSync(file, "utf8"), { babelrc: false, configFile: false, presets: [require.resolve("../node_modules/@babel/preset-react")], plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")] }).code;
  vm.runInNewContext(compiled, { module: mod, exports: mod.exports, window: windowMock, document: documentMock, console, require: id => {
    if (id === "react") return react;
    if (id.includes("services/api")) return { __esModule: true, default: api };
    if (id.includes("SocketContext")) return { useSocket: () => ({ isConnected: connected, on }) };
    if (id.startsWith(".")) return load(path.resolve(path.dirname(file), id + (path.extname(id) ? "" : ".js")));
    throw Error(`Unexpected import ${id}`);
  } }, { filename: file });
  return mod.exports;
}
const useSummary = load(path.join(root, "pages/Financeiro/useSubscriptionSummary.js")).default;
const status = load(path.join(root, "pages/Financeiro/subscriptionSync.js")).subscriptionStatusInfo;
const render = companyId => { stateIndex = refIndex = effectIndex = 0; const result = useSummary({ companyId }); while (pendingEffects.length) pendingEffects.shift()(); return result; };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const summary = (id, planStatus = "active") => ({ company: { id, status: planStatus !== "inactive", dueDate: "2026-11-28" }, planStatus, counters: { overdue: 0 } });
(async () => {
  render(1); assert.equal(calls.length, 1, "initial connected socket does not duplicate initial read");
  calls[0].resolve({ data: summary(1) }); await flush(); assert.equal(render(1).summary.planStatus, "active");
  listeners.window.get("focus")(); assert.equal(calls.length, 2);
  listeners.socket.get("company-1-subscription")({ companyId: 1, reason: "administrative_update" });
  listeners.socket.get("company-1-subscription")({ companyId: 1, reason: "invoice_cancelled" });
  assert.equal(calls.length, 2, "event burst queues one fresh read instead of concurrent requests");
  calls[1].resolve({ data: summary(1, "inactive") }); await flush();
  assert.equal(calls.length, 3); assert.equal(render(1).summary.planStatus, "active", "invalidated inactive reply cannot overwrite current data");
  calls[2].resolve({ data: summary(1) }); await flush();
  listeners.socket.get("company-1-subscription")({ companyId: 9 }); assert.equal(calls.length, 3, "foreign tenant event ignored");
  documentMock.visibilityState = "hidden"; listeners.document.get("visibilitychange")(); assert.equal(calls.length, 3);
  documentMock.visibilityState = "visible"; listeners.document.get("visibilitychange")(); assert.equal(calls.length, 4);
  calls[3].reject(new Error("network offline")); await flush();
  const failed = render(1); assert(failed.error); assert.equal(failed.loading, false); assert.equal(failed.refreshing, false); assert.equal(failed.summary.planStatus, "active");
  connected = false; render(1); connected = true; render(1); assert.equal(calls.length, 5, "reconnection reloads without polling");
  calls[4].resolve({ data: summary(1, "inactive") }); await flush(); assert.equal(render(1).summary.planStatus, "inactive", "explicit administrative disable is respected");
  listeners.window.get("focus")(); assert.equal(calls.length, 6);
  assert.equal(render(2).summary, null, "old tenant hidden synchronously"); assert.equal(calls.length, 7);
  calls[5].resolve({ data: summary(1) }); await flush(); assert.equal(render(2).summary, null);
  calls[6].resolve({ data: summary(1) }); await flush(); assert(render(2).error, "mismatched company DTO rejected");
  render(2).refresh(); assert.equal(calls.length, 8); calls[7].resolve({ data: summary(2) }); await flush(); assert.equal(render(2).summary.company.id, 2);
  render(2).refresh(); const beforeUnmount = writes; for (const effect of effects) effect.cleanup?.();
  calls[8].resolve({ data: summary(2, "inactive") }); await flush(); assert.equal(writes, beforeUnmount, "unmounted request cannot mutate state");
  assert.equal(listeners.window.size, 0); assert.equal(listeners.document.size, 0); assert.equal(listeners.socket.size, 0);
  assert.equal(status("inactive").label, "Assinatura inativa"); assert(!status("inactive").label.includes("pagamento"));
  assert.equal(status("active", 30).label, "Ativo"); assert.equal(status("unknown").label, "Situação indisponível");
  const pageSource = fs.readFileSync(path.join(root, "pages/Financeiro/index.js"), "utf8");
  const ast = babel.parseSync(pageSource, { babelrc: false, configFile: false, presets: [require.resolve("../node_modules/@babel/preset-react")] });
  const findCheckout = node => {
    if (!node || typeof node !== "object") return null;
    if (node.type === "VariableDeclarator" && node.id?.name === "handleCheckout") return node.init;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) { for (const child of value) { const result = findCheckout(child); if (result) return result; } }
      else if (value && typeof value === "object") { const result = findCheckout(value); if (result) return result; }
    }
    return null;
  };
  const checkoutNode = findCheckout(ast); assert(checkoutNode);
  const checkoutRequests = [], dialogs = [], notices = [], checkoutScope = { current: { companyId: 1, active: true } }, userForCheckout = { companyId: 1 };
  let refreshes = 0;
  const checkout = vm.runInNewContext(`(${pageSource.slice(checkoutNode.start, checkoutNode.end)})`, {
    checkoutScope, user: userForCheckout, api: { post: () => new Promise((resolve, reject) => checkoutRequests.push({ resolve, reject })) },
    setPayingId() {}, setRegenerating() {}, setPaymentDialog: value => dialogs.push(value),
    toast: { success: text => notices.push(text) }, toastError: error => notices.push(error), loadSummary: () => refreshes++, isSuperAdmin: false
  });
  const oldCheckout = checkout({ id: 8 });
  checkoutScope.current.active = false; checkoutScope.current = { companyId: 2, active: true }; userForCheckout.companyId = 2;
  checkoutRequests[0].resolve({ data: { reused: true, paymentLink: "https://example.test/old-company" } }); await oldCheckout;
  assert.equal(dialogs.length, 0, "stale checkout cannot reopen another tenant's payment dialog"); assert.equal(refreshes, 0); assert.equal(notices.length, 0);
  const freshCheckout = checkout({ id: 9 }); checkoutRequests[1].resolve({ data: { reused: true, paymentLink: "https://example.test/current-company" } }); await freshCheckout;
  assert.equal(dialogs.length, 1); assert.equal(refreshes, 1);
  checkoutScope.current.active = false; await checkout({ id: 10 }); assert.equal(checkoutRequests.length, 2, "disposed action scope cannot send a new checkout");
  console.log("PASS subscription summary sync: tenant DTO guard, event/focus/visibility/reconnect, coalescing, stale replies, network retry, explicit inactive status, cleanup, checkout tenant guard and JSX parse");
})().catch(error => { console.error(error); process.exitCode = 1; });
