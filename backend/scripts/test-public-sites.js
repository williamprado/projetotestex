/* Isolated contracts: no production DB, network, provider calls or full application boot. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const ts = require("../node_modules/typescript");
const { Op } = require("../node_modules/sequelize");
class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}
function load(file, mocks = {}, environment = {}) {
  const filename = path.resolve(__dirname, "../src", file);
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  });
  const module = { exports: {} };
  const requireMock = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.endsWith("errors/AppError")) return AppError;
    if (name.includes("normalizeSafeUrl")) return load("helpers/normalizeSafeUrl.ts");
    if (name.includes("isSafeWebhookUrl")) return load("helpers/isSafeWebhookUrl.ts");
    if (name === "sequelize") return { Op, QueryTypes: { SELECT: "SELECT" } };
    if (name.startsWith(".")) throw new Error(`Mock missing: ${name}`);
    return require(name);
  };
  vm.runInNewContext(
    result.outputText,
    {
      module,
      exports: module.exports,
      require: requireMock,
      Buffer,
      URL,
      process: { env: environment },
      console,
      setTimeout,
      clearTimeout,
      Map,
      Set
    },
    { filename }
  );
  return module.exports;
}
const validation = () => load("services/PublicSiteServices/SiteValidation.ts");
const formConfig = V =>
  V.form({
    enabled: true,
    privacy: "Li o aviso de privacidade",
    fields: [
      { key: "name", type: "name", mapping: "name", required: true },
      { key: "phone", type: "phone", mapping: "phone", required: true },
      { key: "email", type: "email", mapping: "email" }
    ],
    destination: { webhookId: 10 }
  });

async function core() {
  const V = validation();
  const planSection = V.pricing({ enabled: true, planIds: [3, "7", 3], featuredPlanId: 7, amount: 1, plans: [{ id: 999 }] });
  assert.deepEqual(Array.from(planSection.planIds), [3, 7]);
  assert.equal(planSection.featuredPlanId, 7);
  assert.equal(planSection.amount, undefined, "prices cannot be embedded in page configuration");
  assert.equal(planSection.plans, undefined);
  assert.equal(V.pricing({ planIds: [3], featuredPlanId: 99 }).featuredPlanId, null);
  const marketing = V.pricing({planIds:[3],layout:"compact",animation:"float",sectionBackground:"#123456",cards:{3:{description:"Detalhes",extraFeatures:["Suporte",{bad:true}],badge:"Destaque",backgroundColor:"#ffff00",buttonColor:"#0000ff",amount:1},99:{description:"Fora da seleção"}}});
  assert.equal(marketing.cards[3].description,"Detalhes");
  assert.equal(marketing.cards[3].amount,undefined,"marketing never overrides catalog price");
  assert.deepEqual(marketing.cards[3].extraFeatures,["Suporte"]);
  assert.equal(marketing.cards[99],undefined);
  assert.equal(marketing.layout,"compact");assert.equal(marketing.animation,"float");
  assert.equal(V.pricing({cards:{3:{backgroundColor:"url(javascript:bad)"}},planIds:[3],animation:"javascript:bad"}).cards[3].backgroundColor,"#ffffff");
  assert.equal(V.pricing({animation:"javascript:bad"}).animation,"none");
  assert.deepEqual(V.legacyContent({layout:{order:["planos","faq","planos","unknown"],hidden:["faq","unknown"]}}).layout,{order:["planos","faq"],hidden:["faq"]});
  for (const planIds of [[-1], [1.5], ["x"], [true], [[1]], [Number.MAX_SAFE_INTEGER + 1]]) assert.throws(() => V.pricing({ enabled: true, planIds }));
  assert.throws(() => V.pricing({ enabled: true, planIds: [] }));
  const design = V.content("vsl", { title: "Texto salvo", design: { layout: "split", heroImage: "https://cdn.example.test/screenshot.png", heroImageAlt: "Tela real", badges: ["CRM"], stats: [{ value: "3", label: "Etapas" }], sectionColumns: 3 }, sections: [{ id: "beneficios", title: "Organização", subtitle: "Descrição curta", imageAlt: "Detalhe", tone: "green" }] });
  assert.equal(design.title, "Texto salvo");
  assert.equal(design.design.heroImageAlt, "Tela real");
  assert.equal(design.design.sectionColumns, 3);
  assert.equal(design.sections[0].subtitle, "Descrição curta");
  assert.equal(design.sections[0].tone, "green");
  assert.throws(() => V.content("sales", { design: { heroImage: "javascript:alert(1)" } }));
  assert.equal(V.legacyContent({ hero: { title: "Conteúdo existente" }, pricing: { enabled: true, planIds: [3] } }).hero.title, "Conteúdo existente");
  for (const kind of ['sales', 'vsl', 'capture', 'article']) {
    assert.equal(V.content(kind, { supportWidgetEnabled: false }).supportWidgetEnabled, false);
    assert.equal(V.content(kind, {}).supportWidgetEnabled, true);
  }
  assert.equal(V.legacyContent({ supportWidgetEnabled: false }).supportWidgetEnabled, false);
  assert.equal(V.legacyContent({ testimonials: { badgeMode: "tag", badgeLabel: "Teste", items: [] } }).testimonials.badgeMode, "tag");
  assert.equal(V.legacyContent({ testimonials: { badgeMode: "hidden", items: [] } }).testimonials.badgeMode, "hidden");
  assert.equal(V.legacyContent({ testimonials: { disclaimerText: "Aviso editado", items: [] } }).testimonials.disclaimerText, "Aviso editado");
  assert.equal(V.legacyContent({ testimonials: { disclaimerText: "", items: [] } }).testimonials.disclaimerText, "");
  assert(!Object.prototype.hasOwnProperty.call(V.legacyContent({ testimonials: { items: [] } }).testimonials, "disclaimerText"));
  assert.equal(V.legacyContent({ testimonials: { disclaimerText: "a".repeat(600), items: [] } }).testimonials.disclaimerText.length, 500);
  assert.equal(V.legacyContent({ testimonials: { badgeMode: "invalid", items: [] } }).testimonials.badgeMode, "illustrative");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "//evil.test",
    "https://user:pass@evil.test"
  ])
    assert.throws(() => V.safeLink(url));
  assert.strictEqual(V.safeLink("/cadastro/campanha"), "/cadastro/campanha");
  assert.throws(() => V.slug("../../admin"));
  assert.throws(() => V.tracking({ gtm: "GTM-ABCD", ga4: "G-ABCD123" }));
  assert.throws(() => V.tracking({ ga4: "AW-123456" }));
  assert.strictEqual(
    V.video({ type: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" }).url,
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
  );
  assert.throws(() => V.video({ type: "embed", url: "https://admin.example.test/player" }, []));
  assert.strictEqual(
    V.video({ type: "embed", url: "https://player.example.test/watch", delay: 20 }, [
      "player.example.test"
    ]).delay,
    0
  );
  const config = formConfig(V);
  assert.strictEqual(
    V.validateSubmission(config, { name: "Maria", phone: "(77) 98888-7777", companyId: 999 }).phone,
    "5577988887777"
  );
  assert(
    !Object.hasOwn(
      V.validateSubmission(config, { name: "Maria", phone: "77988887777" }),
      "companyId"
    )
  );
  assert.throws(
    () => V.validateSubmission(config, { name: "M", phone: "123", email: "bad" }),
    e => Boolean(e.fields.name && e.fields.phone && e.fields.email)
  );
  assert.throws(() => V.form({ enabled: true, fields: [{ key: "tenant", type: "text" }] }));
  assert.throws(() => V.form({ fields: [{ key: "name", mapping: "name", type: "text" }] }));
  const migrated = V.legacyContent({
    hero: { title: "Texto salvo" },
    audiences: {
      items: [
        { name: "A", icon: "🏠" },
        { name: "B", icon: "❓" }
      ]
    },
    testimonials: { items: [] }
  });
  assert.strictEqual(migrated.hero.title, "Texto salvo");
  assert.strictEqual(migrated.audiences.items[0].icon.name, "home");
  assert.strictEqual(migrated.audiences.items[1].icon.review, true);
}

async function assets() {
  const tempRoot = fs.mkdtempSync(path.join(require("os").tmpdir(), "wa-site-assets-test-"));
  const S = load("services/PublicSiteServices/SiteAssets.ts", {
    "../../config/upload": { directory: tempRoot },
    "./SiteValidation": validation()
  });
  assert(
    S.sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0 L20 20" stroke="#123456"/></svg>'
    ).includes("path")
  );
  for (const s of [
    '<svg onload="alert(1)"></svg>',
    "<svg><script>alert(1)</script></svg>",
    '<svg><image href="https://evil.test/x"/></svg>',
    "<!DOCTYPE svg><svg/>",
    '<svg><path fill="url(https://evil.test)"/></svg>',
    "<svg><foreignObject/></svg>",
    "<svg><g></svg>",
    "<svg/> <svg/>"
  ])
    assert.throws(() => S.sanitizeSvg(s));
  await assert.rejects(() =>
    S.storeAsset(1, { mimetype: "image/png", size: 5, buffer: Buffer.from("hello") })
  );
  const Jimp = require("../node_modules/jimp");
  const png = await new Jimp(2, 2, 0x10b981ff).getBufferAsync(Jimp.MIME_PNG);
  const url = await S.storeAsset(7, { mimetype: "image/png", size: png.length, buffer: png });
  assert(url.startsWith("/public/company7/site-assets/"));
  assert(fs.existsSync(path.join(tempRoot, "company7", "site-assets", path.basename(url))));
  assert(!fs.existsSync(path.join(tempRoot, "company8")));
  await assert.rejects(() => S.storeAsset(7, { mimetype: "image/png", size: 1048577, buffer: png }));
  const oversized = Buffer.from(png); oversized.writeUInt32BE(5000, 16);
  await assert.rejects(() => S.storeAsset(7, { mimetype: "image/png", size: oversized.length, buffer: oversized }));
  assert(path.resolve(tempRoot).startsWith(path.resolve(require("os").tmpdir()) + path.sep + "wa-site-assets-test-"));
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

async function tenant() {
  const sites = [
    { company_id: 1, domain: "one.example.test", identity: { name: "One" } },
    { company_id: 2, domain: "two.example.test", identity: { name: "Two" } }
  ];
  const db = {
    query: async (query, { replacements: r }) =>
      query.includes("domain=:host") ? sites.filter(s => s.domain === r.host) : []
  };
  const S = load(
    "services/PublicSiteServices/SiteStore.ts",
    {
      "../../database": db,
      "../../models/Setting": {},
      "../../models/User": {},
      "../../models/Company": { findByPk: async id => ({ id }) },
      "./SiteValidation": validation()
    },
    { FRONTEND_URL: "https://one.example.test" }
  );
  const req = host => ({ headers: { origin: `https://${host}` } });
  assert.strictEqual((await S.siteForRequest(req("two.example.test"))).identity.name, "Two");
  await assert.rejects(
    () => S.siteForRequest(req("unknown.example.test")),
    e => e.statusCode === 404
  );
  await assert.rejects(
    () => S.scope({ user: { profile: "admin", companyId: 2 }, query: { companyId: 1 } }),
    e => e.statusCode === 403
  );
  assert.strictEqual(
    await S.scope({
      user: { profile: "admin", super: true, companyId: 1 },
      query: { companyId: 2 }
    }),
    2
  );
  const pub = S.publicContent({
    id: "p",
    kind: "capture",
    published_content: {
      title: "Published",
      form: {
        destination: { webhookId: 4, external: { url: "https://private.test", secret: "SECRET" } },
        fields: []
      }
    },
    content: { title: "Unpublished draft" }
  });
  assert.strictEqual(pub.content.title, "Published");
  assert(!JSON.stringify(pub).includes("SECRET"));
  assert(!pub.content.form.destination);
}

async function submissions() {
  const V = validation(),
    rows = [],
    leads = [],
    contacts = [],
    opportunities = [],
    deliveries = [];
  let failDestination = false,
    createdCards = 0;
  const sql = async (query, r) => {
    if (query.startsWith("INSERT INTO public_submissions")) {
      if (!rows.some(s => s.document_id === r.doc && s.idempotency_key === r.key))
        rows.push({
          id: r.id,
          document_id: r.doc,
          idempotency_key: r.key,
          company_id: r.companyId,
          payload: JSON.parse(r.payload),
          destination: JSON.parse(r.destination),
          status: "pending",
          attempts: 0
        });
      return [];
    }
    if (query.startsWith("SELECT id,status"))
      return rows.filter(s => s.document_id === r.doc && s.idempotency_key === r.key);
    if (query.startsWith("SELECT * FROM public_submissions"))
      return rows.filter(s => s.id === r.id && s.status === "pending");
    if (query.includes("SET status='processed'")) {
      const s = rows.find(s => s.id === r.id);
      s.status = "processed";
      s.lead_id = r.lead;
      s.opportunity_id = r.opp;
      return [];
    }
    if (query.includes("error='CRM_DELIVERY_FAILED'")) {
      const s = rows.find(s => s.id === r.id);
      s.attempts++;
      return [];
    }
    return [];
  };
  const hook = { id: 10, stageId: 7, tagId: null, receivedCount: 0, update: async () => {} };
  const service = load("services/PublicSiteServices/SubmissionService.ts", {
    "../../database": { transaction: async fn => fn({}) },
    "./SiteStore": { sql },
    "./SiteValidation": V,
    "../../models/LeadIntakeWebhook": {
      findOne: async ({ where }) => {
        assert.strictEqual(where.companyId, 2);
        return failDestination ? null : hook;
      }
    },
    "../../models/PipelineStage": {
      findOne: async ({ where }) => ({ id: where.id, pipelineId: 6 })
    },
    "../../models/User": {},
    "../../models/Tag": {},
    "../../models/LeadTag": {},
    "../../models/CrmLead": {
      findOne: async ({ where }) =>
        leads.find(
          l =>
            l.companyId === where.companyId &&
            where[Op.or].some(f => f.phone && f.phone === l.phone)
        ),
      create: async (data, options) => {
        assert.strictEqual(options.hooks, false);
        assert(options.transaction);
        const l = { id: leads.length + 1, ...data };
        leads.push(l);
        return l;
      }
    },
    "../../models/Contact": {
      findOne: async ({ where }) =>
        contacts.find(c => c.companyId === where.companyId && c.number === where.number),
      create: async (data, options) => {
        assert.strictEqual(options.hooks, false);
        assert(options.transaction);
        const c = { id: contacts.length + 1, ...data };
        contacts.push(c);
        return c;
      }
    },
    "../../models/Opportunity": {
      findOne: async ({ where }) =>
        opportunities.find(o => o.companyId === where.companyId && o.leadId === where.leadId)
    },
    "../OpportunityServices/CreateOpportunityService": async data => {
      createdCards++;
      const o = { id: opportunities.length + 1, ...data };
      opportunities.push(o);
      return o;
    },
    "../../models/LeadIntakeDelivery": { create: async data => deliveries.push(data) },
    "../../models/CompanyLeadFieldSetting": {},
    "../../models/CrmLeadCustomFieldValue": {},
    "../PipelineServices/PublishCrmLeadEventService": async () => {},
    "./ExternalDelivery": { processExternal: async () => {} }
  });
  const doc = {
    id: "page",
    slug: "campanha",
    kind: "capture",
    published_content: { form: formConfig(V) }
  };
  const body = {
    idempotencyKey: "same-delivery-key-123",
    fields: { name: "Maria", phone: "77988887777" },
    privacy: true,
    marketing: false,
    tenant: 999,
    pipelineId: 999
  };
  const a = await service.acceptSubmission(2, doc, body),
    b = await service.acceptSubmission(2, doc, body);
  assert.strictEqual(a.protocol, b.protocol);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].company_id, 2);
  assert.strictEqual(rows[0].destination.webhookId, 10);
  assert.strictEqual(rows[0].payload.consent.marketing, false);
  await service.processSubmission(a.protocol);
  await service.processSubmission(a.protocol);
  assert.strictEqual(createdCards, 1);
  assert.strictEqual(leads.length, 1);
  assert.strictEqual(deliveries.length, 1);
  const c = await service.acceptSubmission(2, doc, {
    ...body,
    idempotencyKey: "distinct-delivery-key-456"
  });
  await service.processSubmission(c.protocol);
  assert.strictEqual(createdCards, 1);
  assert.strictEqual(leads.length, 1);
  const d = await service.acceptSubmission(2, doc, {
    ...body,
    idempotencyKey: "failed-delivery-key-789"
  });
  failDestination = true;
  await service.processSubmission(d.protocol);
  assert.strictEqual(rows.find(s => s.id === d.protocol).status, "pending");
  assert.strictEqual(rows.length, 3);
  await assert.rejects(() => service.acceptSubmission(2, doc, { ...body, privacy: false }));
}

async function external() {
  let address = "127.0.0.1";
  const E = load("services/PublicSiteServices/ExternalDelivery.ts", {
    "dns/promises": { lookup: async () => [{ address }] },
    "../../helpers/crypto": { decrypt: x => x },
    "./SiteStore": { sql: async () => [] }
  });
  for (const ip of [
    "127.0.0.1",
    "10.1.1.1",
    "169.254.169.254",
    "192.168.0.1",
    "100.64.1.1",
    "198.18.0.1",
    "::1"
  ])
    assert.strictEqual(E.publicAddress(ip), false);
  await assert.rejects(() => E.resolveDestination("https://example.test/webhook"));
  address = "93.184.216.34";
  assert.strictEqual((await E.resolveDestination("https://example.test/webhook")).address, address);
  await assert.rejects(() => E.resolveDestination("http://example.test/webhook"));
  await assert.rejects(() => E.resolveDestination("https://example.test:8443/webhook"));
}
async function schema() {
  let statement = "";
  const M = load("database/migrations/20261010120000-create-public-sites.ts").default;
  await M.up({
    sequelize: {
      transaction: async fn => fn({}),
      query: async q => {
        statement += q;
      }
    }
  });
  assert(statement.includes("UNIQUE(document_id, idempotency_key)"));
  assert(statement.includes("published_content JSONB"));
  assert(statement.includes("UNIQUE(company_id, kind, slug)"));
  assert(statement.includes("external_status"));
}

async function publication() {
  const V = validation();
  const file = path.resolve(__dirname, "../src/controllers/PublicSiteController.ts");
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText;
  const mocks = {};
  for (const [, name] of compiled.matchAll(/require\("([^"]+)"\)/g))
    if (name.startsWith(".")) mocks[name] = {};
  let updates = 0;
  const doc = {
    id: "test",
    company_id: 2,
    kind: "capture",
    revision: 2,
    content: { title: "Published title", form: { enabled: true } }
  };
  const store = {
    scope: async () => 2,
    getSite: async () => ({}),
    siteForRequest: async () => ({ company_id: 2, identity: { name: "Own brand" } }),
    findDocument: async () => doc,
    assertReferences: async () => {},
    publicContent: d => ({ content: d.published_content }),
    sql: async query => {
      if (query.startsWith("UPDATE public_documents")) {
        updates++;
        doc.published_content = JSON.parse(JSON.stringify(doc.content));
        return [doc];
      }
      if (query.includes("kind='sales'"))
        return [{ status: "archived", published_at: new Date().toISOString() }];
      return [];
    }
  };
  mocks["../services/PublicSiteServices/SiteStore"] = store;
  mocks["../services/PublicSiteServices/PublicPlanService"] = {
    publicPlans: async () => [],
    hydratePublicPlanSections: async page => page
  };
  mocks["../services/PublicSiteServices/SiteValidation"] = V;
  mocks["../database"] = { transaction: async fn => fn({}) };
  mocks["../models/Setting"] = {
    findAll: async ({ where }) =>
      where.key === "landingEnabled"
        ? [{ value: "enabled" }]
        : [{ value: '{"hero":{"title":"Old landing"}}' }]
  };
  mocks["../errors/AppError"] = AppError;
  const C = load("controllers/PublicSiteController.ts", mocks);
  let response;
  const res = {
    json: value => {
      response = value;
      return res;
    }
  };
  await assert.rejects(
    () => C.publish({ params: { id: "test" }, body: { revision: 1 }, user: { id: 4 } }, res),
    e => e.statusCode === 409
  );
  assert.strictEqual(updates, 0);
  await C.publish({ params: { id: "test" }, body: { revision: 2 }, user: { id: 4 } }, res);
  doc.content.title = "New unpublished draft";
  assert.strictEqual(doc.published_content.title, "Published title");
  await C.publicRoot({}, res);
  assert.strictEqual(response.legacy, null);
  assert.strictEqual(response.productLoginAllowed, false);
}

const blocks = { core, assets, tenant, submissions, external, schema, publication };
(async () => {
  const name = process.argv[2];
  if (!blocks[name]) throw new Error("Choose core, assets, tenant, submissions, external, schema");
  await blocks[name]();
  console.log(`PASS public sites: ${name}`);
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
