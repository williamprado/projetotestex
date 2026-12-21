/* Focused catalog contract + real cards rendering, without application boot or network. */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const React = require("../node_modules/react"), ReactDOMServer = require("../node_modules/react-dom/server");
const babel = require("../node_modules/@babel/core");
const root = path.resolve(__dirname, "../src"), cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const compiled = babel.transformFileSync(filename, { babelrc: false, configFile: false, presets: [require.resolve("../node_modules/@babel/preset-react")], plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")] }).code;
  const requireMock = name => {
    if (name.endsWith(".css")) return {};
    if (name.includes("services/api")) return { __esModule: true, default: { get: () => { throw Error("Unexpected network"); } }, openApi: { get: () => { throw Error("Unexpected network"); } } };
    if (!name.startsWith(".")) return require(require.resolve(name, { paths: [path.resolve(__dirname, "../node_modules")] }));
    let next = path.resolve(path.dirname(filename), name);
    if (!path.extname(next)) next = fs.existsSync(next + ".js") ? next + ".js" : path.join(next, "index.js");
    return load(next);
  };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: requireMock, console, URL, setTimeout, clearTimeout }, { filename });
  return module.exports;
}
const { planPeriod, planPrice, selectedPublicPlans, planSignupUrl, resolvePublicPlan } = load(path.join(root, "components/PublicSite/publicPlans.js"));
const plans = [
  { id: 42, name: "Profissional real", amount: "129.90", recurrence: "TRIMESTRAL", users: 8, connections: 2, queues: 3, useWhatsapp: true, useInstagram: false, useKanban: true, trial: true, trialDays: 99 },
  { id: 77, name: "Plano anual", amount: "900", recurrence: "ANUAL", users: 12, connections: 4, queues: 5 }
];
assert.strictEqual(planPeriod("TRIMESTRAL"), "trimestre");
assert.strictEqual(planPeriod("SEMESTRAL"), "semestre");
assert.strictEqual(planPeriod("ANUAL"), "ano");
assert.strictEqual(planPeriod("unknown"), "período contratado");
assert(planPrice("129.90").includes("129,90"));
assert.strictEqual(planPrice(undefined), "Consulte as condições");
assert.strictEqual(resolvePublicPlan(plans, "77").id, 77);
assert.strictEqual(resolvePublicPlan(plans, "999"), null, "unavailable selection must not silently change plan");
assert.strictEqual(resolvePublicPlan([], undefined), null);
assert.strictEqual(resolvePublicPlan(plans).id, 42);
assert.strictEqual(selectedPublicPlans(plans, [77, 999, 42]).map(plan => plan.id).join(","), "77,42");
assert.strictEqual(planSignupUrl(77), "/cadastro?planId=77");
const Cards = load(path.join(root, "components/PublicSite/PublicPlanSection.js")).default;
const config = { enabled: true, title: "Planos reais", subtitle: "Escolha", planIds: [77, 42], featuredPlanId: 42, buttonLabel: "Selecionar" };
const html = ReactDOMServer.renderToStaticMarkup(React.createElement(Cards, { config, plans }));
assert(html.includes('href="/cadastro?planId=77"'));
assert(html.includes('href="/cadastro?planId=42"'));
assert(html.includes("129,90") && html.includes("por trimestre"));
assert(html.includes("8 usuário(s)") && html.includes("2 conexão(ões)"));
assert(html.includes("CRM Kanban") && !html.includes("Instagram"));
assert(!html.includes("99 dias"), "global trial policy must not be misrepresented by per-plan trialDays");
assert(html.indexOf("Plano anual") < html.indexOf("Profissional real"));
const preview = ReactDOMServer.renderToStaticMarkup(React.createElement(Cards, { config, plans, preview: true }));
assert(!preview.includes('href="/cadastro?planId='), "preview must not create signup navigation");
assert.strictEqual(ReactDOMServer.renderToStaticMarkup(React.createElement(Cards, { config: { enabled: false }, plans })), "");
const customConfig = { ...config, layout: "compact", animation: "float", sectionBackground: "#0f172a", cards: {
  42: { description: "Consultoria <script>não executa</script>", extraFeatures: ["Implantação acompanhada", "Treinamento"], badge: "Mais escolhido", backgroundColor: "#e2bf63", borderColor: "#83610b", buttonColor: "#0033aa", buttonLabel: "Quero este plano", amount: "0.01", users: 999 }
} };
const custom = ReactDOMServer.renderToStaticMarkup(React.createElement(Cards, { config: customConfig, plans }));
assert(custom.includes("Implantação acompanhada") && custom.includes("Treinamento") && custom.includes("Mais escolhido"));
assert(custom.includes("Consultoria &lt;script&gt;não executa&lt;/script&gt;") && !custom.includes("<script>"));
assert(custom.includes("#e2bf63") && custom.includes("#0033aa") && custom.includes("wa-plan-float"));
assert(custom.includes("Quero este plano") && custom.includes("129,90") && custom.includes("8 usuário(s)"));
assert(!custom.includes("0,01") && !custom.includes("999 usuário(s)"), "marketing presentation cannot override catalog facts");
const { planCard, planColor, planFirstMonthAmount, planTextColor } = load(path.join(root, "components/PublicSite/publicPlans.js"));
const luminance = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(n => n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[0.2126,0.7152,0.0722][i],0);
for (const background of ["#ffffff","#000000","#808080","#767676","#e2bf63","#0033aa"]) {
  const fg=luminance(planTextColor(background)),bg=luminance(background);
  assert((Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05)>=4.5, `contrast for ${background}`);
}
assert(!custom.includes("opacity:0.8") && !custom.includes("opacity:0.85"), "custom colors must retain full computed contrast");
assert.equal(planColor("red;position:fixed", "safe"), "safe");
assert.equal(planCard({cards:{42:{extraFeatures:Array(30).fill("a".repeat(200)),description:"a".repeat(600)}}},42).extraFeatures.length,15);
assert.equal(planCard({cards:{42:{description:"a".repeat(600)}}},42).description.length,500);
assert.equal(planFirstMonthAmount({amount:197,firstMonthAmount:39.9,recurrence:"MENSAL"}),39.9);
assert.equal(planFirstMonthAmount({amount:197,firstMonthAmount:39.9,recurrence:"ANUAL"}),null);
assert.equal(planFirstMonthAmount({amount:197,firstMonthAmount:197,recurrence:"MENSAL"}),null);
const { planBillingLabel } = load(path.join(root, "components/PublicSite/publicPlans.js"));
assert(planBillingLabel({amount:197,firstMonthAmount:39.9,recurrence:"MENSAL"}).includes("39,90 no primeiro mês; depois"));
assert(!planBillingLabel({amount:197,firstMonthAmount:39.9,recurrence:"ANUAL"}).includes("primeiro mês"));
const intro = ReactDOMServer.renderToStaticMarkup(React.createElement(Cards, {config:{...config,planIds:[42]},plans:[{...plans[0],amount:197,firstMonthAmount:39.9,recurrence:"MENSAL"}]}));
assert(intro.includes("39,90") && intro.includes("depois") && intro.includes("197,00"));
const effects = fs.readFileSync(path.join(root,"components/PublicSite/public-plan-effects.css"),"utf8");
assert(effects.includes("prefers-reduced-motion: reduce") && effects.includes("animation: none !important"));
const { mergeContent } = load(path.join(root, "pages/SalesLanding/defaultContent.js"));
const saved = { hero: { title: "Título salvo", badges: ["Meu selo"] }, pricing: config, testimonials: { items: [{ name: "Registro existente" }] } };
const merged = mergeContent(saved);
assert.strictEqual(merged.hero.title, "Título salvo");
assert.strictEqual(merged.hero.badges[0], "Meu selo");
assert.strictEqual(merged.testimonials.items[0].name, "Registro existente");
assert.strictEqual(merged.pricing.planIds.join(","), "77,42");
assert.strictEqual(mergeContent({ hero: { title: "Antigo" } }).pricing.enabled, false);
for (const file of ["pages/Cadastro/index.js", "pages/SalesLanding/index.js", "pages/SalesLandingAdmin/index.js", "components/PublicSite/PricingEditor.js"]) {
  babel.transformFileSync(path.join(root, file), { babelrc: false, configFile: false, presets: [require.resolve("../node_modules/@babel/preset-react")] });
}
const signup = fs.readFileSync(path.join(root, "pages/Cadastro/index.js"), "utf8");
assert(!signup.includes("defaultPlans") && !signup.includes("planId: 1"));
assert(!signup.includes('console.log("handleSignUp called with values:'));
assert(signup.includes("const finalPlanId = selectedPlan?.id") && signup.includes("plans.some(plan"));
const quizPlan = signup.slice(signup.indexOf("      case 6:"), signup.indexOf("      case 7:"));
assert(quizPlan.includes('value={selectedPlanId || ""}') && quizPlan.includes("onPlanChange(event.target.value)"), "quiz selector must change the submitted selectedPlan, not only Formik values");
assert(signup.includes("onPlanChange={handlePlanChange}") && signup.includes("onChange={event => handlePlanChange(event.target.value)}"), "both selectors must share one authoritative plan change handler");
console.log("PASS public plans: real catalog cards, recurrence, ordered selection, query signup, unavailable selection, old content, draft safety");
