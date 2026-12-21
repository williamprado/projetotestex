/* Render only the new public components with real React/Material UI. No bundler or app boot. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const React = require("../node_modules/react"),
  ReactDOMServer = require("../node_modules/react-dom/server");
const { MemoryRouter } = require("../node_modules/react-router-dom");
const { ServerStyleSheets } = require("../node_modules/@material-ui/core/styles");
const babel = require("../node_modules/@babel/core");
const root = path.resolve(__dirname, "../src"),
  cache = new Map();
const legacyPreviewFlags = [];
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const requireMock = (name) => {
    if (name.endsWith(".css")) return {};
    if (name === "../SalesLanding") {
      const real = load(path.join(root, "pages/SalesLanding/index.js"));
      return {
        __esModule: true,
        default: (props) => {
          legacyPreviewFlags.push(props.preview);
          return React.createElement(real.default, props);
        },
      };
    }
    if (name === "../Login") return { __esModule: true, default: () => null };
    if (!name.startsWith("."))
      return require(require.resolve(name, {
        paths: [path.resolve(__dirname, "../node_modules")],
      }));
    let next = path.resolve(path.dirname(filename), name);
    if (!path.extname(next))
      next = fs.existsSync(next + ".js") ? next + ".js" : path.join(next, "index.js");
    return load(next);
  };
  const compiled = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [require.resolve("../node_modules/@babel/preset-react")],
    plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")],
  }).code;
  vm.runInNewContext(
    compiled,
    {
      module,
      exports: module.exports,
      require: requireMock,
      console,
      process: { env: {} },
      window: {
        _env_: {},
        location: {
          origin: "https://brand.example.test",
          hostname: "brand.example.test",
          pathname: "/vsl/test",
        },
      },
      localStorage: { getItem: () => null },
      URLSearchParams,
      URL,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    },
    { filename }
  );
  return module.exports;
}
function render(component) {
  const sheets = new ServerStyleSheets();
  const html = ReactDOMServer.renderToString(
    sheets.collect(React.createElement(MemoryRouter, null, component))
  );
  return { html, css: sheets.toString() };
}
const identity = {
  name: "Marca de teste",
  primaryColor: "#065183",
  secondaryColor: "#2563eb",
  loginUrl: "/login",
  phone: "",
  privacyUrl: "/privacidade",
};
const { defaults } = load(path.join(root, "components/PublicSite/siteUtils.js"));
const doc = defaults("capture");
doc.id = "test-page";
doc.title = "Solicite informações";
doc.content.title = doc.title;
doc.content.subtitle =
  "Página de teste de layout. Nenhuma oferta ou resultado comercial é simulado.";
doc.content.form.privacy = "Li o aviso de privacidade.";
const { ConversionView } = load(path.join(root, "pages/ConversionPage/index.js"));
const capture = render(React.createElement(ConversionView, { page: doc, identity, preview: true }));
assert(capture.html.includes("Marca de teste"));
assert(capture.html.includes("Nome"));
assert(capture.html.includes("Telefone com DDD"));
assert(!capture.html.includes("googletagmanager"));

doc.content.design = {
  layout: "split",
  eyebrow: "A sua operação",
  heroImage: "https://example.test/product.webp",
  heroImageAlt: "Tela real do CRM",
  badges: ["CRM e atendimento"],
  stats: [{ value: "CRM", label: "Oportunidades organizadas" }],
  sectionColumns: 3,
};
doc.content.sections = [
  {
    id: "feature",
    type: "text",
    title: "Organize sua operação",
    body: "Conteúdo existente preservado",
    subtitle: "Equipe e processos",
    tone: "green",
    visible: true,
  },
  {
    id: "faq",
    type: "faq",
    title: "Como começar?",
    body: "Configure seu canal",
    visible: true,
  },
  {
    id: "hidden",
    title: "Seção escondida",
    body: "Não exibir",
    visible: false,
  },
];
const enhanced = render(
  React.createElement(ConversionView, { page: doc, identity, preview: true })
);
assert(enhanced.html.includes("conversion-hero split"));
assert(enhanced.html.includes('alt="Tela real do CRM"'));
assert(enhanced.html.includes("Conteúdo existente preservado"));
assert(enhanced.html.includes("<summary>Como começar?</summary>"));
assert(!enhanced.html.includes("Seção escondida"));
assert(enhanced.html.includes("Oportunidades organizadas"));

const legacyLive = render(
  React.createElement(ConversionView, {
    page: {
      id: "legacy-test",
      kind: "sales",
      slug: "principal",
      title: "Principal",
      content: { legacy: { pricing: { enabled: true, planIds: [1] } } },
    },
    identity,
    preview: false,
  })
);
assert(legacyLive.html.includes("public-site-shell") || legacyLive.html.includes("MuiContainer"));
for (const [badgeMode, expected] of [["tag", "Organização QA"], ["illustrative", "Exemplo editado QA"], ["hidden", ""]]) {
  const card = render(React.createElement(ConversionView, {
    page: { id: "badge-test", kind: "sales", title: "Principal", content: { legacy: {
      testimonials: { badgeMode, badgeLabel: "Exemplo editado QA", items: [{kind:"example", name:"Pessoa QA",tag:"Organização QA",text:"Texto QA"}] }
    } } }, identity, preview:false
  })).html;
  if (expected) assert(card.includes(expected), badgeMode);
  else { assert(!card.includes("Organização QA")); assert(!card.includes("Exemplo editado QA")); }
  assert(card.includes("personagens fictícios"), "disclosure stays visible");
}
for (const disclaimerText of ["Aviso personalizado <script>QA</script>", ""]) {
  const html = render(React.createElement(ConversionView, {
    page: { id:"notice-test",kind:"sales",title:"Principal",content:{legacy:{testimonials:{disclaimerText,subtitle:"Subtítulo preservado",badgeMode:"tag",items:[{name:"QA",tag:"Tag preservada",text:"Conteúdo"}]}}}},identity,preview:false
  })).html;
  assert(html.includes("Subtítulo preservado") && html.includes("Tag preservada"));
  assert(!html.includes("personagens fictícios"), "explicit notice overrides historical default");
  if (disclaimerText) assert(html.includes("Aviso personalizado &lt;script&gt;QA&lt;/script&gt;"));
}
assert.strictEqual(
  legacyPreviewFlags[legacyPreviewFlags.length - 1],
  false,
  "Live legacy must forward preview mode rather than disable its plan CTAs"
);
render(
  React.createElement(ConversionView, {
    page: { id: "legacy-preview", kind: "sales", title: "Preview", content: { legacy: {} } },
    identity,
    preview: true,
  })
);
assert.strictEqual(
  legacyPreviewFlags[legacyPreviewFlags.length - 1],
  true,
  "Draft legacy preview must keep plan signup disabled"
);
const { HelpArticleView } = load(path.join(root, "pages/PublicHelp/index.js"));
const article = render(
  React.createElement(HelpArticleView, {
    identity,
    preview: true,
    article: {
      id: "test-article",
      title: "Artigo de teste",
      content: {
        subtitle: "Fixture de validação",
        body: "## Orientação\nUse a busca para localizar conteúdo.\n\n<script>alert(1)</script>\n\n[Link inseguro](javascript:alert(1))",
        seo: {},
      },
    },
  })
);
assert(!article.html.includes("<script>"));
assert(!article.html.includes('href="javascript:'));
assert(article.html.includes("Central de Ajuda"));
const { default: Layout } = load(path.join(root, "components/PublicSite/LegacyLayout.js"));
const layout = render(
  React.createElement(
    Layout,
    {
      content: {
        layout: { order: ["faq", "funcionalidades"], hidden: ["sobre"] },
        faq: { items: [{}] },
        features: { items: [{}] },
        about: { description: "hidden" },
      },
    },
    React.createElement("section", { id: "funcionalidades" }, "Features"),
    React.createElement("section", { id: "sobre" }, "Hidden"),
    React.createElement("section", { id: "faq" }, "FAQ")
  )
);
assert(layout.html.indexOf('id="faq"') < layout.html.indexOf('id="funcionalidades"'));
assert(!layout.html.includes('id="sobre"'));
if (process.argv[2]) {
  const output = path.resolve(process.argv[2]);
  fs.mkdirSync(output, { recursive: true });
  for (const [name, result] of Object.entries({ capture, enhanced, article }))
    fs.writeFileSync(
      path.join(output, `${name}.html`),
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><style>body{margin:0}${
        result.css
      }${fs.readFileSync(
        path.join(root, "components/PublicSite/conversion-page.css"),
        "utf8"
      )}</style></head><body>${result.html}</body></html>`
    );
}
console.log("PASS public-site render: capture, safe article, legacy order/visibility");
