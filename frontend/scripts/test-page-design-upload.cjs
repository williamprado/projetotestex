/* Regression: upload completion must merge into the latest design, not its starting snapshot. */
const assert = require("assert");
const path = require("path");
const fs = require("fs");
const vm = require("vm");
const babel = require("../node_modules/@babel/core");
const filename = path.resolve(__dirname, "../src/components/PublicSite/PageDesignEditor.js");
const refs = [];
let cursor = 0;
const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useRef: (value) => refs[cursor++] || (refs[cursor - 1] = { current: value }),
};
const moduleValue = { exports: {} };
const compiled = babel.transformSync(fs.readFileSync(filename, "utf8"), {
  babelrc: false,
  configFile: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")],
}).code;
vm.runInNewContext(compiled, {
  module: moduleValue,
  exports: moduleValue.exports,
  require: (name) =>
    name === "react"
      ? React
      : name === "./siteUtils"
      ? { safeHref: (value) => value }
      : new Proxy({}, { get: (_, key) => key }),
});
const Editor = moduleValue.exports.default;
const Upload = () => null;
let updated;
const render = (value) => {
  cursor = 0;
  return Editor({
    value,
    onChange: (next) => {
      updated = next;
    },
    upload: Upload,
    params: { companyId: 1 },
  });
};
const findUpload = (node) =>
  node && typeof node === "object"
    ? node.type === Upload
      ? node
      : node.children?.flat(Infinity).map(findUpload).find(Boolean)
    : null;
const first = render({ layout: "center", stats: [] });
const originalUpload = findUpload(first);
assert(originalUpload);
render({
  layout: "split",
  stats: [{ value: "CRM", label: "Etapas" }],
  heroImageAlt: "Captura atual",
});
originalUpload.props.onUploaded("/public/new.png");
assert.strictEqual(updated.layout, "split");
assert.strictEqual(updated.stats[0].value, "CRM");
assert.strictEqual(updated.heroImageAlt, "Captura atual");
assert.strictEqual(updated.heroImage, "/public/new.png");
console.log("PASS conversion design upload preserves concurrent layout, stats and alt edits");
