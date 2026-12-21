const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const babel = require('../node_modules/@babel/core');
const compile = file => babel.transformSync(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
  configFile: false, babelrc: false, presets: [require.resolve('../node_modules/@babel/preset-react')],
  plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code;
let pathname = '/vsl/primeira', state = null, context, effects = [];
const React = {
  createContext(value) { context = { value, Provider: 'Provider' }; return context; },
  createElement(type, props) { return { type, props }; },
  useState(initial) { return [state, next => { state = typeof next === 'function' ? next(state) : next; }]; },
  useCallback: fn => fn, useMemo: fn => fn(), useContext: c => c.value,
  useEffect(fn) { effects.push(fn); }
};
function load(file, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(compile(file), { module, exports: module.exports,
    require(id) { if (id in dependencies) return dependencies[id]; throw Error('Unexpected import ' + id); }
  });
  return module.exports;
}
const policy = load('context/SupportWidgetContext.js', { react: React, 'react-router-dom': { useLocation: () => ({ pathname }) } });
function render() { const tree = policy.SupportWidgetProvider({ children: null }); context.value = tree.props.value; return tree.props.value; }
assert.equal(render().visible, false, 'published page hidden until its own policy is loaded');
const clearFirst = context.value.register({ pathname, enabled: true });
assert.equal(render().visible, true);
pathname = '/vsl/segunda'; assert.equal(render().visible, false, 'prior page policy cannot enable a new route');
context.value.register({ pathname, enabled: false }); clearFirst();
assert.equal(render().visible, false, 'old page cleanup cannot overwrite new page policy');
context.value.register({ pathname, enabled: true }); assert.equal(render().visible, true);
pathname = '/atendimentos'; assert.equal(render().visible, true, 'customer inbox remains eligible for central widget');
pathname = '/cadastro/campanha'; state = null; assert.equal(render().visible, false, 'capture pages also wait for policy');
policy.useSupportWidgetPage(false, true); effects.pop()(); assert.equal(state, null, 'editor previews cannot disable the real app widget');

// Execute actual page entry components with stale data from a previous route.
function pageEnabled(file, states, match) {
  let index = 0, enabled;
  const react = { ...React, useState: () => [states[index++], () => {}], useEffect: () => {} };
  const source = compile(file), module = { exports: {} };
  const stub = { __esModule: true, default: () => null };
  vm.runInNewContext(source, { module, exports: module.exports, URLSearchParams,
    require(id) {
      if (id === 'react') return react;
      if (id === 'react-router-dom') return { useLocation: () => ({ pathname: '/suporte/pt-br/artigos/novo', search: '' }), Link: 'a' };
      if (id === '../../context/SupportWidgetContext') return { useSupportWidgetPage(value) { enabled = value; } };
      if (id === '@material-ui/core') return { Box: 'div', Button: 'button', Typography: 'p', CircularProgress: 'span' };
      return stub;
    }
  });
  module.exports.default({ match }); return enabled;
}
const conversion = { page: { content: { supportWidgetEnabled: true } } };
assert.equal(pageEnabled('pages/ConversionPage/index.js', [conversion, '', 'sales:antiga'], { path: '/vendas/:slug', params: { slug: 'nova' } }), false);
assert.equal(pageEnabled('pages/ConversionPage/index.js', [conversion, '', 'sales:nova'], { path: '/vendas/:slug', params: { slug: 'nova' } }), true);
assert.equal(pageEnabled('pages/PublicHelp/index.js', ['', { help: {}, article: { content: {} } }, '', 'antigo'], { params: { slug: 'novo' } }), false);

const defaults = load('pages/SalesLanding/defaultContent.js', {});
assert.equal(defaults.mergeContent({ supportWidgetEnabled: false }).supportWidgetEnabled, false, 'legacy editor preserves disabled setting across reload');
console.log('PASS support page policies: published controls, route changes, stale cleanup/data, preview isolation and legacy persistence');
