const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("../node_modules/typescript");

const loadTsModule = (filePath, dependencies) => {
  const text = fs.readFileSync(filePath, "utf8");
  const js = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const context = {
    exports: {},
    require(request) {
      if (Object.prototype.hasOwnProperty.call(dependencies, request)) return dependencies[request];
      throw new Error(`Unexpected dependency: ${request}`);
    }
  };
  vm.runInNewContext(js, context, { filename: filePath });
  return context.exports;
};

const sourcePath = path.resolve(
  __dirname,
  "../src/services/AgentActionService/ExecuteAgentActionService.ts"
);
const source = fs.readFileSync(sourcePath, "utf8");
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

let policy = ["move_crm_stage", "list_professionals"];
const executions = [];
const professionalLookups = [];
const sandbox = {
  exports: {},
  require(request) {
    if (request.endsWith("errors/AppError")) return { default: AppError };
    if (request.endsWith("IntegrationsServices/AiCrmTools")) {
      return {
        executeCrmTool: async (...args) => {
          executions.push(args);
          return { success: true, toolName: args[0] };
        },
        isCrmToolName: name => ["move_crm_stage", "update_crm_opportunity"].includes(name)
      };
    }
    if (request.endsWith("PromptToolSettingService/ListPromptToolSettingsService")) {
      return { default: async ({ surface }) => {
        assert(["text", "hub", "voice"].includes(surface));
        return policy;
      } };
    }
    if (request.endsWith("ListAgentProfessionalsService")) {
      return { default: async (companyId, args) => {
        professionalLookups.push({ companyId, args });
        return { success: true, professionals: [], total: 0 };
      } };
    }
    if (request.endsWith("models/Contact") || request.endsWith("models/Ticket")) {
      return { default: class {} };
    }
    throw new Error(`Unexpected dependency: ${request}`);
  }
};
vm.runInNewContext(javascript, sandbox, { filename: sourcePath });
const dispatch = sandbox.exports.executeAgentAction;
const ticket = { id: 10, companyId: 7 };
const contact = { id: 11, companyId: 7 };

(async () => {
  for (const surface of ["text", "hub", "voice"]) {
    const result = await dispatch({
      companyId: 7,
      promptId: 3,
      surface,
      toolName: "move_crm_stage",
      args: { stageId: 4 },
      ticket,
      contact
    });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(result)), {
      success: true,
      toolName: "move_crm_stage"
    });
  }
  assert.strictEqual(executions.length, 3);

  for (const surface of ["text", "hub", "voice"]) {
    const result = await dispatch({
      companyId: 7,
      promptId: 3,
      surface,
      toolName: "list_professionals",
      args: { weekday: "segunda" },
      ticket,
      contact
    });
    assert.strictEqual(result.success, true);
  }
  assert.strictEqual(professionalLookups.length, 3);
  assert(professionalLookups.every(lookup => lookup.companyId === 7));

  policy = [];
  await assert.rejects(
    dispatch({ companyId: 7, promptId: 3, surface: "text", toolName: "move_crm_stage", args: {}, ticket, contact }),
    error => error.statusCode === 403
  );
  await assert.rejects(
    dispatch({ companyId: 7, promptId: null, surface: "hub", allowedTools: [], toolName: "move_crm_stage", args: {}, ticket, contact }),
    error => error.statusCode === 403
  );
  await assert.rejects(
    dispatch({ companyId: 8, promptId: null, surface: "hub", allowedTools: ["move_crm_stage"], toolName: "move_crm_stage", args: {}, ticket, contact }),
    error => error.statusCode === 403
  );
  await assert.rejects(
    dispatch({ companyId: 7, promptId: null, surface: "hub", allowedTools: ["send_product"], toolName: "send_product", args: {}, ticket, contact }),
    error => error.statusCode === 400
  );
  assert.strictEqual(executions.length, 3, "unauthorized actions must not reach the executor");
  assert.strictEqual(professionalLookups.length, 3, "unauthorized lookups must not reach the service");

  const professionalFile = path.resolve(__dirname, "../src/services/AgentActionService/ListAgentProfessionalsService.ts");
  let queriedCompanyId;
  const professionals = [
    { id: 1, nome: "Ana", ativo: true, servicos: ["Consulta"], agenda: [{ dia: "segunda" }], comissao: 90 },
    { id: 2, nome: "Bruno", ativo: false, servicos: ["Retorno"], agenda: [{ dia: "terça" }] }
  ];
  const listProfessionals = loadTsModule(professionalFile, {
    "../ProfissionalService/ListProfissionaisService": {
      default: async ({ companyId }) => { queriedCompanyId = companyId; return professionals; }
    }
  }).default;
  const filtered = await listProfessionals(7, { service_name: "cons", weekday: "segunda", only_active: true, limit: 99 });
  assert.strictEqual(queriedCompanyId, 7);
  assert.strictEqual(filtered.total, 1);
  assert.strictEqual(filtered.professionals[0].id, 1);
  assert(!Object.prototype.hasOwnProperty.call(filtered.professionals[0], "comissao"), "internal commission must not be disclosed");
  assert.strictEqual(filtered.professionals.length, 1, "filters must apply before results are returned");

  const idempotencyFile = path.resolve(__dirname, "../src/services/VoiceAgentService/VoiceActionIdempotency.ts");
  const resolveIdempotencyKey = loadTsModule(idempotencyFile, { crypto: require("crypto") }).default;
  const autoMutationKey = resolveIdempotencyKey("call-1", "create_contact_schedule", "", false, { scheduleId: 12, startDatetime: "2026-11-03T10:00:00-03:00" });
  assert.match(autoMutationKey, /^[a-f0-9]{64}$/);
  assert.strictEqual(resolveIdempotencyKey("call-1", "create_contact_schedule", "", false, { startDatetime: "2026-11-03T10:00:00-03:00", scheduleId: 12 }), autoMutationKey, "server idempotency key must ignore object property order");
  assert.match(resolveIdempotencyKey("call-1", "create_contact_schedule", "stable-key", false), /^[a-f0-9]{64}$/);
  const readKey = resolveIdempotencyKey("call-1", "list_professionals", "", true);
  assert.match(readKey, /^[a-f0-9]{64}$/);
  assert.notStrictEqual(resolveIdempotencyKey("call-1", "list_professionals", "", true), readKey, "separate read executions receive distinct trace keys");
  assert.strictEqual(resolveIdempotencyKey("x".repeat(180), "list_professionals", "", true), null);

  const instructionsFile = path.resolve(__dirname, "../src/services/AgentActionService/BuildAgentActionInstructions.ts");
  const instructions = loadTsModule(instructionsFile, {
    "../IntegrationsServices/AiToolCatalog": { AI_TOOL_CATALOG: [
      { name: "list_professionals", description: "Lista os profissionais.", howToUse: "Use filtros de serviço." },
      { name: "create_contact_schedule", description: "Programa compromisso.", howToUse: "Use os dados do agendamento." },
      { name: "send_product", description: "Envia produto.", howToUse: "Depende do WhatsApp." }
    ] },
    "./ExecuteAgentActionService": { isAgentActionName: name => name === "list_professionals" }
  }).default;
  const hubInstructions = instructions(["list_professionals", "send_product"], "hub");
  assert(hubInstructions.includes("list_professionals"));
  assert(!hubInstructions.includes("send_product"), "transport-specific tools must not be presented as shared actions");
  const voiceInstructions = instructions(["list_professionals"], "voice");
  assert(voiceInstructions.includes("\"toolName\":"));
  const voiceAppointmentInstructions = instructions(["create_contact_schedule"], "voice");
  assert(voiceAppointmentInstructions.includes("compromisso real"));
  assert(voiceAppointmentInstructions.includes("appointment"));

  console.log("Agent action, lookup, instructions and voice idempotency checks passed");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
