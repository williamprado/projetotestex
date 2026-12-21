const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const babel = require("../node_modules/@babel/core");
const path = require("path");
const base = path.resolve(__dirname, "../src/pages/GroupManagement");
const compile = file => babel.transformSync(fs.readFileSync(path.join(base, file), "utf8"), {
  configFile: false, babelrc: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")]
}).code;
const mod = { exports: {} };
vm.runInNewContext(compile("groupPhotos.js"), { module: mod, exports: mod.exports, Map, Promise });
const { createGroupPhotoLoader } = mod.exports;
(async () => {
  let clock = 0, calls = 0, active = 0, peak = 0;
  const resolvers = [];
  const loader = createGroupPhotoLoader(async group => {
    calls++; active++; peak = Math.max(peak, active);
    await new Promise(resolve => resolvers.push(resolve));
    active--; return group.id === "empty" ? null : "https://cdn.whatsapp.net/photo";
  }, () => clock);
  const a = { id: "a", whatsappId: 1 };
  const first = loader("company:1", a);
  assert.strictEqual(loader("company:1", a), first, "inflight coalescing");
  const second = loader("company:2", a);
  const third = loader("company:1", { ...a, whatsappId: 2 });
  await new Promise(setImmediate);
  assert.equal(calls, 2); assert.equal(peak, 2);
  resolvers.shift()(); resolvers.shift()();
  await new Promise(setImmediate);
  assert.equal(calls, 3); resolvers.shift()();
  await Promise.all([first, second, third]);
  assert.equal(await loader("company:1", a), "https://cdn.whatsapp.net/photo"); assert.equal(calls, 3);
  clock = 600001;
  const expired = loader("company:1", a); await new Promise(setImmediate); assert.equal(calls, 4); resolvers.shift()(); await expired;
  const changed = loader("company:1", a, 1); await new Promise(setImmediate); assert.equal(calls, 5); resolvers.shift()(); await changed;
  let failures = 0;
  const negative = createGroupPhotoLoader(async () => { failures++; throw new Error("offline"); }, () => clock);
  assert.equal(await negative("x", a), null); assert.equal(await negative("x", a), null); assert.equal(failures, 1);
  clock += 60001; await negative("x", a); assert.equal(failures, 2);
  loader.seed("company:1", a, 9, "https://cdn.whatsapp.net/new");
  assert.equal(await loader("company:1", a, 9), "https://cdn.whatsapp.net/new");
  assert.equal(calls, 5, "manual refresh seeds list and header without duplicate requests");
  const React = require("../node_modules/react");
  let hook = 0, nextPhoto, photoUpdate;
  const react = { ...React, useRef: () => ({ current: null }), useEffect: () => {}, useState: initial => {
    const index = hook++;
    return [index === 1 ? nextPhoto : initial, value => { if (index === 1) photoUpdate = value; }];
  } };
  const component = { exports: {} };
  vm.runInNewContext(compile("GroupAvatar.js"), { module: component, exports: component.exports, require: name => {
    assert.equal(name, "react"); return react;
  } });
  const props = { group: { ...a, subject: "Grupo teste" }, scope: "company:1", loader, prominent: true };
  const fallback = component.exports.default(props);
  assert.equal(fallback.props.children.type, "span");
  assert.equal(fallback.props.children.props.children, "G");
  hook = 0; nextPhoto = { identity: "company:1:1:a:0", url: "https://cdn.whatsapp.net/photo" };
  const image = component.exports.default(props).props.children;
  assert.equal(image.type, "img"); assert.equal(image.props.height, 96);
  assert.equal(image.props.referrerPolicy, "no-referrer");
  image.props.onError(); assert.strictEqual(photoUpdate, null);
  hook = 0;
  const changedGroup = component.exports.default({ ...props, group: { ...props.group, id: "other" } });
  assert.equal(changedGroup.props.children.type, "span", "never display previous group image during transitions");
  compile("index.js");
  console.log("Group photo checks passed: session/connection isolation, coalescing, concurrency, expiry, invalidation, negative cache, JSX compilation.");
})().catch(error => { console.error(error); process.exitCode = 1; });
