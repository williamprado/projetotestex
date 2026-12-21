const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const React = require('../node_modules/react'), ReactDOMServer = require('../node_modules/react-dom/server');
const babel = require('../node_modules/@babel/core');
const themeModule = {exports:{}};
vm.runInNewContext(babel.transformFileSync(path.join(__dirname, '../src/components/InternalSupport/supportTheme.js'), {
  configFile:false,babelrc:false,plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code, {module:themeModule,exports:themeModule.exports});
const testReact = { ...React, useState(initial) {
  let value = typeof initial === 'function' ? initial() : initial;
  if (value?.name === 'Suporte') value = { ...value, widgetConfig: {
    title: 'Como podemos ajudar?', subtitle: 'Equipe de suporte', accentColor: '#087f8c',
    announcements: [{ title: '<script>alert(1)</script>', text: 'Uma novidade real', url: 'https://example.test/help' }, { title: 'URL bloqueada', url: 'javascript:alert(1)' }],
    helpUrl: 'https://example.test/support'
  } };
  return [value, () => {}];
} };
const widgetModule = { exports: {} }, window = { location: { origin: 'https://app.example', search: '' } };
window.parent = window;
const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/pages/SupportWidget/index.js'), 'utf8'), {
  configFile: false, babelrc: false, presets: [require.resolve('../node_modules/@babel/preset-react')],
  plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]
}).code;
vm.runInNewContext(code, { module: widgetModule, exports: widgetModule.exports, URL, URLSearchParams, window,
  require(id) {
    if (id === 'react') return testReact;
    if (id === '../../config') return { getBackendUrl: () => 'https://api.example' };
    if (id === './support-widget.css') return {};
    if (id === '../../components/InternalSupport/supportTheme') return themeModule.exports;
    throw Error(id);
  }
});
const html = ReactDOMServer.renderToStaticMarkup(React.createElement(widgetModule.exports.default, { match: { params: { publicId: 'a'.repeat(64) } } }));
for (const text of ['Como podemos ajudar?', 'Início', 'Mensagens', 'Ajuda', 'Faça uma pergunta', 'Reportar um problema', 'Sugerir uma melhoria', 'Uma novidade real']) assert(html.includes(text));
assert(html.includes('&lt;script&gt;')); assert(!html.includes('<script>')); assert(!html.includes('href="javascript:'));
assert(html.includes('rel="noopener noreferrer"'));
console.log('PASS support widget SSR: home navigation, default shortcuts, configured news and escaped/safe links');
