const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ts = require("../node_modules/typescript");
let superUser = true; const writes = [];
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
function load(relative) {
 const filename = path.resolve(__dirname, "../src", relative), module = { exports: {} };
 const requireMock = name => {
   if (name.includes("SiteValidation")) return load("services/PublicSiteServices/SiteValidation.ts");
   if (name.includes("normalizeSafeUrl")) return load("helpers/normalizeSafeUrl.ts");
   if (name.includes("errors/AppError")) return { __esModule: true, default: AppError };
   if (name.includes("models/User")) return { __esModule: true, default: { findByPk: async () => ({ super: superUser, companyId: 7 }) } };
   if (name.includes("UpdateSettingService")) return { __esModule: true, default: async value => { writes.push(value); return value; } };
   return {};
 };
 const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
 vm.runInNewContext(code, { module, exports: module.exports, require: requireMock, URL, Buffer, console, process: { env: {} } });
 return module.exports;
}
(async () => {
 const { saveLegacyLandingSetting } = load("controllers/SettingController.ts"), req = { user: { id: 9, companyId: 999 } };
 const saved = { hero: { title: "Preservar título salvo", imageUrl: "https://cdn.example.com/hero.png", imageAlt: "Captura real", primaryCta: { label: "Plataforma", href: "/login", newTab: true }, secondaryCta: { label: "Comercial", href: "https://wa.me/123", newTab: false } }, navbar: { ctaLabel: "Cabeçalho", ctaHref: "/planos", ctaNewTab: true }, finalCta: { label: "Final", href: "/final", newTab: false }, testimonials: { items: [{ name: "Exemplo", imageUrl: "https://cdn.example.com/avatar.png", imageAlt: "Personagem", kind: "example" }] } };
 await saveLegacyLandingSetting(req, "landingPageContent", JSON.stringify(saved));
 const stored = JSON.parse(writes[0].value);
 assert.equal(writes[0].companyId, 7); assert.equal(stored.hero.title, saved.hero.title);
 assert.equal(stored.hero.primaryCta.href, "/login"); assert.equal(stored.hero.primaryCta.newTab, true);
 assert.equal(stored.hero.secondaryCta.href, "https://wa.me/123"); assert.equal(stored.hero.secondaryCta.newTab, false);
 assert.equal(stored.navbar.ctaHref, "/planos"); assert.equal(stored.navbar.ctaNewTab, true);
 assert.equal(stored.finalCta.href, "/final"); assert.equal(stored.finalCta.newTab, false);
 assert.equal(stored.testimonials.items[0].kind, "example");
 assert.equal(stored.hero.imageAlt, "Captura real"); assert.equal(stored.testimonials.items[0].imageAlt, "Personagem");
 await saveLegacyLandingSetting(req, "landingPageContent", JSON.stringify(stored)); assert.deepEqual(JSON.parse(writes[1].value), stored);
 for (const href of ["javascript:alert(1)", "data:text/html,x", "//evil.test"]) await assert.rejects(() => saveLegacyLandingSetting(req, "landingPageContent", JSON.stringify({ hero: { primaryCta: { href } } })));
 await assert.rejects(() => saveLegacyLandingSetting(req, "landingPageContent", "{invalid"));
 await assert.rejects(() => saveLegacyLandingSetting(req, "landingEnabled", "wrong"));
 superUser = false; await assert.rejects(() => saveLegacyLandingSetting(req, "landingPageContent", "{}"), error => error.statusCode === 403);
 console.log("PASS actual legacy setting handler: tenant scope, Super Admin permission, safe URLs, independent CTAs and image persistence round trip");
})().catch(error => { console.error(error); process.exitCode = 1; });
