const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const babel = require('../node_modules/@babel/core');
const source = fs.readFileSync(path.join(__dirname, '../src/components/TutorialVideoModal/index.js'), 'utf8')
  .replace('return <Dialog open={open}', 'globalThis.modalHandlers = { save, close }; return <Dialog open={open}');
const code = babel.transformSync(source, { babelrc: false, configFile: false,
  presets: [require.resolve('../node_modules/@babel/preset-react')], plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code;
function harness() {
  const slots = [], effects = [], writes = [], notices = [], callbacks = [];
  let cursor = 0, stateWrites = 0;
  const react = {
    createElement: () => null,
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { stateWrites++; slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect(callback, deps) { const i = cursor++, previous = slots[i];
      if (!previous || deps.some((value, index) => value !== previous.deps[index])) {
        slots[i] = { deps, cleanup: previous?.cleanup }; effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); });
      }
    }
  };
  const write = (id, payload) => new Promise((resolve, reject) => writes.push({ id, payload, resolve, reject }));
  const m = { exports: {} }, context = { module: m, exports: m.exports, console, require: name => {
    if (name === 'react') return react;
    if (name === '@material-ui/core') return new Proxy({}, { get: (_, key) => key });
    if (name === '@material-ui/icons/Close') return () => null;
    if (name === 'react-toastify') return { toast: { success: value => notices.push(value), error: value => notices.push(value) } };
    if (name.endsWith('/tutorialVideoService')) return { updateTutorialVideo: write, createTutorialVideo: payload => write(null, payload) };
    if (name.endsWith('/guideHelpers')) return { GUIDE_ACTIONS: [['', 'None']], guideVideo: () => true };
    throw Error(`Unexpected dependency: ${name}`);
  } };
  vm.createContext(context); vm.runInContext(code, context);
  const component = m.exports.default;
  const render = props => { cursor = 0; component(props); while (effects.length) effects.shift()(); };
  const props = tutorialVideo => ({ open: true, tutorialVideo, onClose: () => callbacks.push('close'), onSuccess: () => callbacks.push('success') });
  return { slots, writes, notices, callbacks, render, props, handlers: () => context.modalHandlers,
    unmount: () => slots.forEach(slot => slot?.cleanup?.()), stateWrites: () => stateWrites };
}
const item = id => ({ id, title: `Tutorial ${id}`, description: null, videoUrl: null, thumbnailUrl: null, contentText: 'Orientação', actionPath: null });
(async () => {
  const gone = harness(), propsA = gone.props(item(1)); gone.render(propsA); gone.render(propsA);
  const pendingA = gone.handlers().save(); await gone.handlers().save();
  assert.equal(gone.writes.length, 1, 'double click cannot submit twice');
  gone.unmount(); const stateBefore = gone.stateWrites(); gone.writes[0].resolve({ data: { id: 1 } }); await pendingA;
  assert.equal(gone.callbacks.length, 0, 'unmounted tenant editor cannot reload or close the new parent');
  assert.equal(gone.notices.length, 0); assert.equal(gone.stateWrites(), stateBefore, 'no state update after unmount');

  const replaced = harness(), first = replaced.props(item(1)), second = replaced.props(item(2));
  replaced.render(first); replaced.render(first); const oldSave = replaced.handlers().save();
  replaced.render(second); replaced.render(second); replaced.writes[0].resolve({ data: { id: 1 } }); await oldSave;
  assert.equal(replaced.callbacks.length, 0, 'old selection cannot invoke the current editor callbacks');
  assert.equal(replaced.slots[0].title, 'Tutorial 2');
  const freshSave = replaced.handlers().save(); replaced.writes[1].resolve({ data: { id: 2 } }); await freshSave;
  assert.deepEqual(replaced.callbacks, ['success', 'close']); assert.equal(replaced.notices.length, 1);

  const closed = harness(), opened = closed.props(item(3)); closed.render(opened); closed.render(opened);
  const closing = closed.handlers().save(); closed.render({ ...opened, open: false });
  closed.writes[0].reject(Error('late server error')); await closing;
  assert.equal(closed.callbacks.length, 0); assert.equal(closed.notices.length, 0, 'closed editor ignores late failure UI');
  console.log('PASS guide editor lifecycle: actual handler with mocked React/API, duplicate submit, unmount, selection replacement, external close and late failures.');
})().catch(error => { console.error(error); process.exitCode = 1; });
