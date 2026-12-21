/* Focused prompt-contract checks. No DB, provider, network or migrations. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");
function load(relative, mocks) {
  const file = path.resolve(__dirname, "../src/services/IntegrationsServices", relative);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
  });
  assert.equal(compiled.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = { exports: {} };
  vm.runInNewContext(compiled.outputText, {
    exports: mod.exports, module: mod,
    require: id => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : require(id)
  });
  return mod.exports;
}
const catalog = load("AiToolCatalog.ts", {});
const { buildAiToolingPromptSection: build } = load("AiPromptTooling.ts", {
  "./AiToolCatalog": catalog,
  "./AiCrmTools": { AI_CRM_TOOL_NAMES: ["get_crm_context", "move_crm_stage", "request_human_handoff"] }
});
let callbacks = 0;
const legacy = (tags, queues) => {
  callbacks++;
  assert.deepEqual(Array.from(queues), ["Comercial"]);
  return "LEGACY_PROVIDER_PROSE";
};
const args = {
  availableQueues: [{ id: 12, name: "Comercial", color: "#001122" }],
  availableUsers: [{ id: 23, name: "Amanda", email: "test@example.invalid" }],
  availableTags: [], availableProdutos: [], availableFerramentas: [], provider: "openai",
  getToolInstructions: legacy, getGeminiToolInstructions: legacy
};
const explicit = build({ ...args, allowedTools: [" SEND_PRODUCT ", "create_contact_schedule"] });
assert(explicit.includes('ID: 12 | Nome: "Comercial"'));
assert(explicit.includes('ID: 23 | Nome: "Amanda"'));
assert(!explicit.includes("undefined"));
assert(explicit.includes("1) send_product"));
assert(!explicit.includes("1) allow_product_resend"));
assert(!explicit.includes("Se não estiver pedido lá, NÃO execute"));
assert(!explicit.includes("Use apenas quando as instruções personalizadas"));
assert(explicit.includes("não exige repetir o nome da ação"));
assert(explicit.includes("autorização revalidada pelo servidor"));
assert(explicit.includes("não reserva consulta"));
assert(explicit.includes("subagente de agenda somente se estiver configurado e autorizado"));
assert(!explicit.includes("LEGACY_PROVIDER_PROSE"));
assert.equal(callbacks, 0);
const empty = build({ ...args, allowedTools: [] });
assert(empty.includes("Nenhuma ferramenta opcional habilitada"));
assert(!empty.includes("1) send_product"));
const fallback = build(args);
assert(fallback.includes("Se não estiver pedido lá, NÃO execute"));
assert(fallback.includes("LEGACY_PROVIDER_PROSE"));
assert.equal(callbacks, 1);
build({ ...args, provider: "gemini" });
assert.equal(callbacks, 2);
for (const name of ["get_contact_schedules", "create_contact_schedule", "update_contact_schedule"]) {
  const spec = catalog.AI_TOOL_CATALOG.find(tool => tool.name === name);
  assert(spec.description.includes("mensage"), name);
  assert(spec.openaiParameters && spec.geminiParameters, name);
}
console.log("AI prompt tooling: focused assertions passed (offline fixtures).");
