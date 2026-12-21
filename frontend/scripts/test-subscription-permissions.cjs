const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const babel = require("../node_modules/@babel/core"), moment = require("../node_modules/moment");
const root = path.resolve(__dirname, "../src");
function load(file, deps) {
  const module = { exports: {} };
  const code = babel.transformSync(fs.readFileSync(path.join(root, file), "utf8"), {
    babelrc: false, configFile: false,
    presets: [require.resolve("../node_modules/@babel/preset-react")],
    plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")]
  }).code;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name in deps) return deps[name];
    throw Error(`Unexpected dependency: ${name}`);
  } });
  return module.exports;
}
const access = load("context/subscriptionPermissionsState.js", { moment });
const loaders = load("utils/subscriptionLoader.js", {});
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const future = moment().add(7, "days").format("YYYY-MM-DD");
const past = moment().subtract(7, "days").format("YYYY-MM-DD");
const active = access.subscriptionAccessActive;
assert.equal(active({ status: true, dueDate: future }), true);
assert.equal(active({ status: false, dueDate: future }), false, "future expiry cannot override explicit suspension");
assert.equal(active({ status: false, billing_cycle: "unlimited" }), false);
assert.equal(active({ status: true, dueDate: past }), false);
assert.equal(active({ status: true, dueDate: past, expiration_date: future }), true, "legacy grant uses the newer valid date");
assert.equal(active({ status: true, dueDate: moment().format("YYYY-MM-DD") }), true, "access includes the expiry day");
assert.equal(active({ status: true, billing_cycle: "unlimited", dueDate: past }), true);
assert.equal(active({ status: true }), true, "same no-expiry behavior as backend");
assert.equal(active({ dueDate: future }), false);
assert.equal(active({ status: false }, { super: true }), true);
assert.equal(active({ status: false }, { profile: "super" }), true);

function mount(user, fetchPlan) {
  const view = { state: null, cleanups: [], refresh: null };
  const effects = [];
  const react = {
    createContext: () => ({ Provider: "provider" }), createElement: () => null,
    useContext: () => ({ user }), useMemo: fn => fn(), useCallback: fn => fn,
    useRef: current => ({ current }),
    useState: initial => { view.state = typeof initial === "function" ? initial() : initial; return [view.state, next => { view.state = typeof next === "function" ? next(view.state) : next; }]; },
    useEffect: fn => effects.push(fn)
  };
  const provider = load("context/PlanPermissionsContext.js", {
    react, "./Auth/AuthContext": { AuthContext: {} }, "../hooks/usePlans": () => ({ getPlanCompany: fetchPlan }),
    "../hooks/useSubscriptionRefresh": options => { view.refresh = options.onRefresh; },
    "./subscriptionPermissionsState": access, "../utils/subscriptionLoader": loaders
  });
  provider.PlanPermissionsProvider({ children: null });
  view.cleanups = effects.map(fn => fn()).filter(Boolean);
  view.dispose = () => view.cleanups.forEach(fn => fn());
  return view;
}

(async () => {
  const pending = [], applied = [], errors = [];
  const loader = loaders.createSubscriptionLoader(() => new Promise((resolve, reject) => pending.push({ resolve, reject })), value => applied.push(value), err => errors.push(err));
  loader.refresh(); loader.refresh(); loader.refresh();
  assert.equal(pending.length, 1, "coalesces requests while the initial read is pending");
  pending[0].resolve("old"); await flush();
  assert.equal(applied.length, 0, "event invalidates the older response");
  assert.equal(pending.length, 2, "one trailing read follows an event burst");
  pending[1].resolve("fresh"); await flush(); assert.deepEqual(applied, ["fresh"]);
  loader.refresh(); loader.dispose(); pending[2].resolve("after cleanup"); await flush();
  assert.deepEqual(applied, ["fresh"]); loader.refresh(); assert.equal(pending.length, 3);

  let response = { id: 5, status: true, dueDate: future, plan: { useKanban: true, useOpenAi: true, aiDailyCredits: 13 } };
  let readCount = 0;
  const view = mount({ companyId: 5, super: false, profile: "admin", company: { status: false, dueDate: past } }, async (_, companyId) => {
    assert.equal(companyId, 5); readCount++; return response;
  });
  await flush(); assert.equal(view.state.planActive, true, "fresh DTO overrides the cached inactive auth company");
  assert.equal(view.state.kanban, true); assert.equal(view.state.aiDailyCredits, 13);
  response = { id: 5, status: false, dueDate: future, plan: { useKanban: false } };
  view.refresh(); await flush(); assert.equal(view.state.planActive, false); assert.equal(view.state.kanban, false); assert.equal(readCount, 2);
  response = { id: 99, status: true, dueDate: future, plan: { useKanban: true } };
  view.refresh(); await flush(); assert.equal(view.state.planActive, false); assert.equal(view.state.kanban, false, "another tenant DTO cannot grant feature access");
  view.dispose();

  const superView = mount({ companyId: 1, super: true, profile: "admin" }, async () => ({ id: 1, status: false, plan: null }));
  await flush(); assert.equal(superView.state.planActive, true, "global Super Admin retains the backend bypass even without a catalog plan"); superView.dispose();
  const failed = mount({ companyId: 5, profile: "admin" }, async () => { throw Error("offline"); });
  await flush(); assert.equal(failed.state.planActive, false); assert.equal(failed.state.loading, false); failed.dispose();
  console.log("PASS subscription permissions: fresh DTO authority, suspension/date semantics, Super Admin bypass, shared-loader coalescing, stale/cleanup guards and feature preservation");
})().catch(error => { console.error(error); process.exitCode = 1; });
