const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const babel = require("../node_modules/@babel/core");
const root = path.resolve(__dirname, "../src/pages");
for (const file of ["SalesLanding/index.js", "SalesLanding/defaultContent.js", "SalesLanding/LandingImage.js", "SalesLanding/landingMedia.js", "SalesLandingAdmin/index.js", "SalesLandingAdmin/LandingImageEditor.js"]) {
  babel.transformSync(fs.readFileSync(path.join(root, file), "utf8"), { filename: file, presets: [require.resolve("../node_modules/@babel/preset-react")], configFile: false, babelrc: false });
}
const moduleValue = { exports: {} };
const transformed = babel.transformSync(fs.readFileSync(path.join(root, "SalesLanding/landingMedia.js"), "utf8"), { plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")], configFile: false, babelrc: false }).code;
vm.runInNewContext(transformed, { exports: moduleValue.exports, module: moduleValue, URL });
const { safeLandingLink, ctaProps } = moduleValue.exports;
const badge = moduleValue.exports.testimonialBadge;
const disclosure = moduleValue.exports.testimonialDisclosure;
assert(disclosure({}).includes("personagens fictícios"));
assert.equal(disclosure({disclaimerText:"Aviso personalizado"}), "Aviso personalizado");
assert.equal(disclosure({disclaimerText:""}), "");
assert.equal(badge({}, {kind:"example",tag:"CRM"}), "Cenário ilustrativo");
assert.equal(badge({badgeMode:"tag"}, {kind:"example",tag:"CRM"}), "CRM");
assert.equal(badge({badgeMode:"hidden"}, {kind:"example",tag:"CRM"}), "");
assert.equal(badge({badgeLabel:"Demonstração"}, {kind:"example"}), "Demonstração");
assert.equal(badge({badgeMode:"tag"}, {}), "");
const luminance = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(n => n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[0.2126,0.7152,0.0722][i],0);
const ratio = (a,b) => { const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); };
for (const color of ["#10b981", "#2563eb", "#ffffff", "#111111", "#777777", "#ff0000"]) {
  assert(ratio(color,moduleValue.exports.textOnBrand(color))>=4.5, `button contrast ${color}`);
  assert(ratio("#f1f5f9",moduleValue.exports.readableBrand(color))>=4.5, `pale surface contrast ${color}`);
}
for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.test", "/\\evil.test", "https://u:p@evil.test", "http://example.com"]) assert.equal(safeLandingLink(bad), "", bad);
assert.equal(safeLandingLink("/login"), "/login");
assert.equal(safeLandingLink("#contato"), "#contato");
assert.equal(ctaProps({}, "/cadastro").href, "/cadastro");
assert.equal(ctaProps({ href: "https://wa.me/5577920107149", newTab: true }, "/cadastro").rel, "noopener noreferrer");
assert.equal(ctaProps({ href: "/login" }, "/cadastro").target, undefined);
const source = fs.readFileSync(path.join(root, "SalesLanding/index.js"), "utf8");
assert(source.includes("content.navbar.ctaHref")); assert(source.includes("ctaProps(content.hero.primaryCta")); assert(source.includes("ctaProps(content.hero.secondaryCta")); assert(source.includes("ctaProps(content.finalCta"));
assert(source.includes("testimonialDisclosure(content.testimonials)"));
console.log("PASS landing JSX, independent CTA destinations, safe URLs, legacy fallback and example disclosure");
