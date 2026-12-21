const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const babel = require("../node_modules/@babel/core");
const themeModule = {exports:{}};
vm.runInNewContext(babel.transformFileSync(path.join(__dirname, '../src/components/InternalSupport/supportTheme.js'), {
  configFile:false,babelrc:false,plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code, {module:themeModule,exports:themeModule.exports});
// Parsing JSX alone misses production rules such as import/first.
require("child_process").execFileSync(process.execPath, ["--max-old-space-size=512", path.join(__dirname, "check-production-lint.cjs")], { stdio: "inherit" });
for (const file of ["pages/SupportChannels/index.js", "pages/SupportWidget/index.js", "components/InternalSupport/index.js", "routes/index.js", "routes/Route.js", "layout/index.js", "pages/Canais/index.js", "components/ConnectionIcon/index.js", "context/SupportWidgetContext.js", "pages/SiteAdmin/index.js", "pages/SalesLandingAdmin/index.js", "pages/ConversionPage/index.js", "pages/PublicHelp/index.js"]) {
  babel.transformSync(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"), { configFile: false, babelrc: false, presets: [require.resolve("../node_modules/@babel/preset-react")] });
}
const source = fs.readFileSync(path.join(__dirname, "../public/support-widget.js"), "utf8");
function mount(channel) {
  let listener, host;
  const document = {
    currentScript: { src: "https://app.example/support-widget.js", getAttribute: () => channel },
    createElement(tag) { return { tag, style: {}, setPointerCapture(){}, append(...children){ this.children = children; }, contentWindow: {}, setAttribute(name, value) { this[name] = value; }, attachShadow() { const shadow = { append(...children) { this.children = children; } }; this.shadow = shadow; return shadow; } }; },
    body: { appendChild(value) { host = value; } }
  };
  vm.runInNewContext(source, { document, URL, window: { location: { origin: "https://client.example" }, addEventListener(type, fn) { if(type === "message") listener = fn; } } });
  return { host, listener };
}
assert.equal(mount('" onload="evil').host, undefined, "invalid channel cannot inject markup");
const { host, listener } = mount("12345678-abcd-1234-abcd-123456789abc");
const [, button, frame] = host.shadow.children;
assert.equal(frame.hidden, true);
assert.equal(frame.src, undefined, "embed initializes only when opened");
button.onclick(); assert.equal(frame.hidden, false);
assert.equal(new URL(frame.src).searchParams.get("origin"), "https://client.example");
assert.equal(frame.src.includes("token"), false, "public embed has no session credential");
listener({ origin: "https://evil.example", source: frame.contentWindow, data: { type: "wa-support-close" } });
assert.equal(frame.hidden, false, "foreign origins cannot control widget");
listener({ origin: "https://app.example", source: {}, data: { type: "wa-support-close" } });
assert.equal(frame.hidden, false, "unrelated windows cannot control widget");
listener({ origin: "https://app.example", source: frame.contentWindow, data: { type: "wa-support-close" } });
assert.equal(frame.hidden, true);
button.onpointerdown({ button:0, pointerId:1, clientX:100, clientY:100, target:button });
button.onpointermove({ pointerId:1, clientX:-5000, clientY:200 });
button.onpointerup(); button.onclick();
assert.equal(frame.hidden,true,"moving the embedded launcher does not activate it");
assert.equal(button.style.left,"8px","embedded launcher remains in viewport");
const toolbar = host.shadow.children[3];
assert(toolbar.children[1]["aria-label"].includes("Restaurar"));
button.onpointerdown({ button:0, pointerId:2, clientX:100, clientY:100, target:button });
button.onpointerup(); button.onclick();
assert.equal(toolbar.hidden,false);
toolbar.children[1].onclick();
assert.notEqual(button.style.left,"8px","embedded reset restores default position");
console.log("Support JSX parse and isolated loader/origin/pointer/reset checks passed");

// Run the actual internal widget effect: secret arrives only from its parent,
// never from a foreign window, URL, or public configuration endpoint.
const effects = [], states = [], parent = {}, widgetModule = { exports: {} };
let widgetListener, fetchCalls = 0;
const react = { createElement: () => null,
  useState(value) { const index = states.length; states.push(typeof value === 'function' ? value() : value); return [states[index], next => { states[index] = next; }]; },
  useRef: value => ({ current: value }), useEffect(fn) { effects.push(fn); } };
const widgetCode = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/pages/SupportWidget/index.js'), 'utf8'), {
  configFile: false, babelrc: false, presets: [require.resolve('../node_modules/@babel/preset-react')], plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code;
vm.runInNewContext(widgetCode, { module: widgetModule, exports: widgetModule.exports, URL, URLSearchParams,
  AbortController, setTimeout, clearTimeout, window: { parent, location: { origin: 'https://app.example', search: '?internal=1&origin=https%3A%2F%2Fapp.example' }, addEventListener(_, fn) { widgetListener = fn; }, removeEventListener() {} },
  fetch() { fetchCalls++; throw Error('Internal widget must not fetch public config'); },
  require(id) { if (id.endsWith('.css')) return {}; if (id === 'react') return react; if (id === '../../components/InternalSupport/supportTheme') return themeModule.exports; if (id === '../../config') return { getBackendUrl: () => 'https://api.example' }; throw Error(id); }
});
parent.postMessage = () => {};
widgetModule.exports.default({ match: { params: { publicId: 'a'.repeat(64) } } });
const cleanup = effects[0]();
assert.equal(fetchCalls, 0);
widgetListener({ origin: 'https://evil.example', source: parent, data: { type: 'wa-support-session', token: 'evil' } });
assert.equal(states[0], '');
widgetListener({ origin: 'https://app.example', source: {}, data: { type: 'wa-support-session', token: 'evil' } });
assert.equal(states[0], '');
widgetListener({ origin: 'https://app.example', source: parent, data: { type: 'wa-support-session', token: 'valid', channel: { name: 'Equipe' } } });
assert.equal(states[0], 'valid');
cleanup();
console.log('PASS internal widget parent/source handshake and no public config request');

// Execute the actual global entry component: iframe routes cannot recursively mount,
// and an authentication change replaces all launcher/session state by React key.
const launcherSource = fs.readFileSync(path.join(__dirname, '../src/components/InternalSupport/index.js'), 'utf8');
const launcherModule = { exports: {} };
let auth = { loading: false, isAuth: false, user: null }, route = '/suporte/pt-br';
const launcherReact = {
  createElement(type, props) { return { type, props }; },
  useContext: () => auth, useEffect() {}, useRef: value => ({ current: value }),
  useMemo: fn => fn(),
  useState: value => [typeof value === 'function' ? value() : value, () => {}]
};
vm.runInNewContext(babel.transformSync(launcherSource, {
  configFile: false, babelrc: false,
  presets: [require.resolve('../node_modules/@babel/preset-react')],
  plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code, {
  module: launcherModule, exports: launcherModule.exports, window: { innerWidth:1024,innerHeight:768 },
  require(id) {
    if (id.endsWith('.css')) return {};
    if (id === './useSupportPosition') return { __esModule: true, default: () => ({ position: {x:0,y:0}, handlers:{}, reset(){} }) };
    if (id === './supportTheme') return themeModule.exports;
    if (id === 'react') return launcherReact;
    if (id === 'react-router-dom') return { useLocation: () => ({ pathname: route }) };
    if (id === '../../services/api') return {};
    if (id === '../../config') return { getBackendUrl: () => 'https://api.example' };
    if (id === '../../context/SupportWidgetContext') return { useSupportWidgetVisibility: () => true };
    if (id === '../../context/Auth/AuthContext') return { AuthContext: {} };
    throw Error(id);
  }
});
const publicLauncher = launcherModule.exports.default();
assert.equal(publicLauncher.props.authenticated, false);
auth = { loading: false, isAuth: true, user: { id: 7, companyId: 10 } };
const loggedLauncher = launcherModule.exports.default();
assert.equal(loggedLauncher.props.authenticated, true);
assert.notEqual(publicLauncher.props.key, loggedLauncher.props.key);
auth.user = { id: 8, companyId: 11 };
assert.notEqual(loggedLauncher.props.key, launcherModule.exports.default().props.key, 'tenant/user changes discard credentials');
route = '/support-widget/' + 'a'.repeat(64);
const iframeLauncher = launcherModule.exports.default();
assert.equal(iframeLauncher.props.hidden, true);
assert.equal(iframeLauncher.type(iframeLauncher.props), null, 'widget frame cannot spawn another launcher');
const routesSource = fs.readFileSync(path.join(__dirname, '../src/routes/index.js'), 'utf8');
const layoutSource = fs.readFileSync(path.join(__dirname, '../src/layout/index.js'), 'utf8');
assert.equal((routesSource.match(/<InternalSupport\s*\/>/g) || []).length, 1);
assert.equal(layoutSource.includes('<InternalSupport />'), false);
assert(launcherSource.includes('credentials: "omit"'), 'anonymous discovery omits authenticated cookies');
console.log('PASS global support launcher route scope, authentication isolation and single root mounting');

// Reproduce save/focus arriving during discovery: coalesce events into one fresh
// request, and never schedule that request after the launcher was unmounted.
(async () => {
  async function scenario(unmountEarly) {
    const launcherEffects = [], listeners = {}, deferred = [];
    const module = { exports: {} };
    const discoveryReact = { ...launcherReact, useEffect(fn) { launcherEffects.push(fn); } };
    vm.runInNewContext(babel.transformSync(launcherSource, {
      configFile: false, babelrc: false,
      presets: [require.resolve('../node_modules/@babel/preset-react')],
      plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
    }).code, {
      module, exports: module.exports, AbortController, setTimeout, clearTimeout,
      fetch() { return new Promise(resolve => deferred.push(resolve)); },
      window: { location: { origin: 'https://app.example' }, addEventListener(type, fn) { listeners[type] = fn; }, removeEventListener(type) { delete listeners[type]; } },
      require(id) {
        if (id.endsWith('.css')) return {};
        if (id === './useSupportPosition') return { __esModule: true, default: () => ({ position: {x:0,y:0}, handlers:{}, reset(){} }) };
        if (id === './supportTheme') return themeModule.exports;
        if (id === 'react') return discoveryReact;
        if (id === 'react-router-dom') return { useLocation: () => ({ pathname: '/' }) };
        if (id === '../../services/api') return {};
        if (id === '../../config') return { getBackendUrl: () => 'https://api.example' };
        if (id === '../../context/SupportWidgetContext') return { useSupportWidgetVisibility: () => true };
    if (id === '../../context/Auth/AuthContext') return { AuthContext: {} };
        throw Error(id);
      }
    });
    auth = { loading: false, isAuth: false, user: null };
    const entry = module.exports.default();
    entry.type({ loading: false, authenticated: false, hidden: false });
    const endLifetime = launcherEffects[0]();
    const cleanup = launcherEffects[1]();
    assert.equal(deferred.length, 1);
    listeners['wa-support-channels-changed']();
    listeners.focus();
    assert.equal(deferred.length, 1, 'events cannot overlap discovery requests');
    if (unmountEarly) { cleanup(); endLifetime(); }
    deferred[0]({ ok: true, json: async () => [] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(deferred.length, unmountEarly ? 1 : 2, 'queued discovery runs once only while mounted');
    if (!unmountEarly) {
      deferred[1]({ ok: true, json: async () => [] });
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(deferred.length, 2);
      cleanup(); endLifetime();
    }
  }
  await scenario(false);
  await scenario(true);
  console.log('PASS support discovery coalesces pending save/focus events and cancels queued work on unmount');
})().catch(error => { console.error(error); process.exitCode = 1; });

const routeGuard = fs.readFileSync(path.join(__dirname, '../src/routes/Route.js'), 'utf8');
assert(routeGuard.includes('supportManagerOnly && !user?.super'), 'support management requires real super flag');
assert(!launcherSource.includes('channels.map'), 'customers never select or configure support channels');
assert(launcherSource.includes('renewals.current < 2'), 'expired support sessions have bounded automatic recovery');
assert(widgetCode.includes('noopener noreferrer'), 'external help links isolate opener');
console.log('PASS central support manager guard, deterministic channel and bounded session recovery');
