const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ts = require('../../backend/node_modules/typescript');
const base = path.resolve(__dirname, '../..');
function load(file, deps = {}) {
  const m = { exports: {} };
  const text = fs.readFileSync(path.join(base, file), 'utf8');
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module: m, exports: m.exports, require: id => {
    if (id in deps) return deps[id]; throw Error('Unexpected import: ' + id);
  } }); return m.exports;
}
const front = load('frontend/src/constants/workspaceMenuOptions.js');
const back = load('backend/src/constants/workspaceMenuOptions.ts');
const sidebar = load('frontend/src/utils/sidebarLayout.js', { '../constants/workspaceMenuOptions': front });
const server = load('backend/src/services/WorkspaceMenuPreferenceService.ts', {
  '../constants/workspaceMenuOptions': back, '../models/CompanyWorkspaceMenuPreference': {}, '../models/UserSidebarMenuOrder': {}
});
const keys = front.WORKSPACE_MENU_OPTIONS.map(row => row.key);
for (const config of [front, back]) {
  const start = config.DEFAULT_WORKSPACE_MENU_LAYOUT.find(group => group.id === 'inicio');
  assert.deepEqual(Array.from(start.items.slice(0, 2)), ['guia-configuracao', 'dashboard']);
  assert(config.WORKSPACE_MENU_OPTIONS.find(row => (row.key || row.menuKey) === 'video-tutorial').superOnly);
}
const legacy = { version: 2, groups: [{ id: 'inicio', title: 'Meu início', items: ['dashboard', 'relatorios'] }, { id: 'sistema', title: 'Meus módulos', items: ['configuracoes', 'crm-kanban', 'tutoriais'] }] };
for (const normalized of [sidebar.hydrateSidebarLayout(legacy, keys), server.normalizeSidebarLayout(legacy)]) {
  assert.deepEqual(Array.from(normalized.groups[0].items.slice(0, 3)), ['guia-configuracao', 'dashboard', 'relatorios']);
  assert(normalized.groups[1].items.includes('crm-kanban'), 'hidden modules retain their saved positions');
  assert(!normalized.groups.some(group => group.items.includes('tutoriais')), 'retired link cannot become a duplicate guide');
}
assert.equal(legacy.groups[0].items.length, 2, 'hydration must not mutate a cached layout');
const personalized = { version: 2, groups: [{ id: 'inicio', title: 'Início', items: ['dashboard'] }, { id: 'custom', title: 'Preferidos', items: ['guia-configuracao'] }] };
for (const normalized of [sidebar.hydrateSidebarLayout(personalized, keys), server.normalizeSidebarLayout(personalized)]) {
  assert(normalized.groups[1].items.includes('guia-configuracao'), 'explicit user placement remains movable');
  assert.equal(normalized.groups.flatMap(group => Array.from(group.items)).filter(key => key === 'guia-configuracao').length, 1);
}
const layout = fs.readFileSync(path.join(base, 'frontend/src/layout/index.js'), 'utf8');
const quick = layout.slice(layout.indexOf('const primaryQuickNavItems'), layout.indexOf('const renderQuickNavItems'));
assert(!quick.includes('/helps') && !quick.includes('Tutoriais'), 'old top tutorial shortcut removed');
assert(layout.includes('path: "/guia-configuracao"'));
const routes = fs.readFileSync(path.join(base, 'frontend/src/routes/index.js'), 'utf8');
assert(routes.includes('path="/helps" component={SetupGuide} isPrivate'));
assert(routes.includes('path="/guia-configuracao" component={SetupGuide} isPrivate'));
console.log('PASS setup guide navigation: first-start position, legacy hydration, custom placement, hidden-item preservation, top shortcut removal, private routes and Super Admin editor.');
