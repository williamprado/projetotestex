const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const React = require('../node_modules/react'), babel = require('../node_modules/@babel/core');
const file = path.resolve(__dirname, '../src/pages/GroupManagement/GroupLifecycleActions.js');
const code = babel.transformFileSync(file, { configFile: false, babelrc: false,
  presets: [require.resolve('../node_modules/@babel/preset-react')], plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code;
let state = [], cursor = 0, calls = [], changed = [], ref = { current: false };
const moduleUnderTest = { exports: {} };
const mui = Object.fromEntries(['Button', 'Dialog', 'DialogActions', 'DialogContent', 'DialogTitle', 'MenuItem', 'TextField', 'Typography'].map(k => [k, k]));
const api = { post: async (url, body) => { calls.push({ url, body }); return { data: { success: true } }; }, put: async (url, body) => { calls.push({ url, body }); return { data: { subject: body.subject } }; } };
vm.runInNewContext(code, { module: moduleUnderTest, exports: moduleUnderTest.exports, URL, require: name => {
  if (name === 'react') return { ...React, useRef: () => ref, useState: () => { const i = cursor++; return [state[i], v => { state[i] = v; }]; } };
  if (name === '@material-ui/core') return mui;
  if (name === 'react-toastify') return { toast: { success() {}, error(e) { throw Error(e); } } };
  if (name === '../../services/api') return { __esModule: true, default: api };
  throw Error(name);
} });
const group = { id: '120123456789@g.us', whatsappId: 8, subject: 'Grupo teste' };
function render(props = {}) {
  cursor = 0;
  const tree = moduleUnderTest.exports.default({ group, connections: [{ id: 8, name: 'Canal', status: 'CONNECTED' }], canEdit: true, onChanged: async (...args) => changed.push(args), ...props });
  const nodes = [];
  function visit(node) { if (!node || typeof node !== 'object') return; nodes.push(node); React.Children.forEach(node.props?.children, visit); }
  visit(tree); return nodes;
}
const confirm = nodes => nodes.find(n => n.type === 'Button' && ['Confirmar', 'Entrar no grupo', 'Processando…'].includes(n.props.children));
(async () => {
  state = ['close', '', '', false]; assert(confirm(render()).props.disabled);
  state[1] = 'Grupo teste'; assert.equal(confirm(render()).props.disabled, false);
  const spaced = { ...group, subject: 'Grupo  teste\u00a0' };
  assert.equal(confirm(render({ group: spaced })).props.disabled, false, 'Displayed single-space name confirms a stored double-space/NBSP name');
  assert.equal(moduleUnderTest.exports.confirmationName('  Cafe\u0301  '), 'Café');
  state[1] = 'Outro grupo'; assert(confirm(render({ group: spaced })).props.disabled);
  state[1] = 'Grupo teste';
  await confirm(render()).props.onClick(); assert.equal(calls[0].url, '/group-management/groups/120123456789%40g.us/close'); assert.equal(calls[0].body.confirmationName, 'Grupo teste'); assert.equal(calls[0].body.confirmationJid, group.id);
  state = ['join', 'https://evil.example/test', 8, false]; assert(confirm(render({ mode: 'join' })).props.disabled);
  state[1] = 'https://chat.whatsapp.com/' + 'A'.repeat(22); assert.equal(confirm(render({ mode: 'join' })).props.disabled, false);
  await confirm(render({ mode: 'join' })).props.onClick(); assert.equal(calls[1].body.whatsappId, 8); assert.equal(calls[1].url, '/group-management/groups/join');
  state = ['rename', 'Novo nome', '', false]; await confirm(render()).props.onClick(); assert.equal(calls[2].body.subject, 'Novo nome');
  state = ['leave', '', '', true]; assert(confirm(render()).props.disabled);
  assert.equal(render({ canEdit: false }).length, 0);
  assert.equal(changed.length, 3);
  console.log('PASS: actual lifecycle UI confirmations, invite validation, request contracts, busy state and admin visibility');
})().catch(e => { console.error(e); process.exitCode = 1; });
