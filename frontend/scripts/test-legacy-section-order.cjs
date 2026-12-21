const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const babel = require("../node_modules/@babel/core");
const root = path.resolve(__dirname, "../src");
const moduleValue = { exports: {} };
vm.runInNewContext(babel.transformFileSync(path.join(root,"components/PublicSite/legacySectionOrder.js"), {
  configFile:false,babelrc:false,plugins:[require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")]
}).code,{module:moduleValue,exports:moduleValue.exports});
const { normalizedLegacyOrder, moveLegacySection } = moduleValue.exports;
const normalize = value => Array.from(normalizedLegacyOrder(value));
const known = normalize();
assert.equal(known.length, 9);
assert.deepEqual(normalize(["planos", "planos", "unknown", "faq"]), ["planos", "faq", ...known.filter(id => !["planos", "faq"].includes(id))]);
const legacy = ["para-quem", "funcionalidades", "como-funciona", "beneficios", "depoimentos", "sobre", "faq", "contato"];
assert.deepEqual(normalize(legacy), [...legacy, "planos"], "old pages keep their prior ordering with new section appended");
const reordered = Array.from(moveLegacySection(legacy, 8, 1));
assert.equal(reordered[1], "planos");
assert.equal(new Set(reordered).size,9);
assert.deepEqual(legacy, ["para-quem", "funcionalidades", "como-funciona", "beneficios", "depoimentos", "sobre", "faq", "contato"], "source order is not mutated");
assert.deepEqual(Array.from(moveLegacySection(legacy,-1,2)),normalize(legacy));
assert.deepEqual(Array.from(moveLegacySection(legacy,1,999)),normalize(legacy));
for (const file of ["components/PublicSite/OrderableLegacySections.js", "components/PublicSite/LegacyLayout.js", "pages/SalesLandingAdmin/index.js"])
  babel.transformFileSync(path.join(root,file),{configFile:false,babelrc:false,presets:[require.resolve("../node_modules/@babel/preset-react")]});
const editor = fs.readFileSync(path.join(root,"pages/SalesLandingAdmin/index.js"),"utf8");
for (const id of known) assert(editor.includes(`data-section-id="${id}"`));
assert(editor.includes('set("layout.order", order)'));
console.log("PASS legacy section order: normalize, deduplicate, preserve old pages, move plans, immutable source and editor JSX contract");
