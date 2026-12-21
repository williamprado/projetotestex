/* Actual shared Copilot action validation/executors. DB and external delivery are isolated. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert"),
  ts = require("../node_modules/typescript");
const events = [];
const appErrorModule = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(
      path.resolve(__dirname, "../src/errors/AppError.ts"),
      "utf8"
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }
  ).outputText,
  { module: appErrorModule, exports: appErrorModule.exports }
);
const AppError = appErrorModule.exports.default;
const models = new Map();
let storedAction;
function model(name) {
  if (models.has(name)) return models.get(name);
  const value = {
    findOne: async ({ where }) => {
      assert.equal(where.companyId, 1, `${name}: scope required`);
      if (name === "AiCopilotAction") return storedAction;
      if (where.id === 99 || (name === "User" && where.id !== 1)) return null;
      return {
        id: where.id || 20,
        name: "Own",
        companyId: 1,
        profile: "admin",
        active: true,
        userId: 1,
        provider: "baileys",
        status: "CONNECTED"
      };
    },
    count: async () => 0,
    create: async data => {
      assert.equal(data.companyId, 1);
      events.push({ name, data });
      const record = {
        ...data,
        id: 100,
        update: async patch => Object.assign(record, patch)
      };
      if (name === "AiCopilotAction") storedAction = record;
      return record;
    }
  };
  models.set(name, value);
  return value;
}
const spy =
  kind =>
  async (...args) => {
    events.push({ kind, args });
    return {
      id: 200,
      postId: "external-post",
      startDatetime: args[0]?.startDatetime
    };
  };
const requireMock = name => {
  if (name === "sequelize") return require("../node_modules/sequelize");
  if (!name.startsWith(".")) return require(name);
  if (name.includes("/models/")) return model(name.split("/").pop());
  if (name.endsWith("/AppError")) return AppError;
  if (name.endsWith("/GetCompanyTimezone"))
    return { getCompanyTimezone: () => "America/Sao_Paulo" };
  if (name.endsWith("/socket"))
    return { getIO: () => ({ to: () => ({ emit: () => {} }) }) };
  if (name.endsWith("/logger")) return { info: () => {}, error: () => {} };
  if (name.endsWith("/CreateAppointmentService")) return spy("appointment");
  if (name.endsWith("/SendMessage")) return { SendMessage: spy("whatsapp") };
  if (name.endsWith("/CheckNumber")) return async number => number;
  if (name.endsWith("/GetEnabledHubSetting"))
    return {
      getEnabledHubSetting: async companyId => {
        assert.equal(companyId, 1);
        return { companyId };
      }
    };
  if (name.endsWith("/ZernioService"))
    return {
      listAccounts: async setting => {
        assert.equal(setting.companyId, 1);
        return [{ id: "own-account", platform: "instagram", name: "Own" }];
      }
    };
  if (name.endsWith("/ZernioPostService"))
    return {
      POST_PLATFORMS: ["instagram"],
      createPost: spy("social"),
      uploadMedia: spy("upload")
    };
  if (name.endsWith("/AiCopilotAttachmentService"))
    return { resolveLocalAttachmentPath: () => null };
  return {};
};
const moduleContext = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(
      path.resolve(
        __dirname,
        "../src/services/AiCopilotService/AiCopilotActionService.ts"
      ),
      "utf8"
    ),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true
      }
    }
  ).outputText,
  {
    module: moduleContext,
    exports: moduleContext.exports,
    require: requireMock,
    console,
    URL,
    process,
    Buffer
  }
);
async function run() {
  const { executeAuthorizedCompanyAction: execute, validateCompanyAction } =
    moduleContext.exports;
  const future = new Date(Date.now() + 86400000).toISOString();
  await assert.rejects(() =>
    execute(1, 99, "create_social_post", { content: "X", publishMode: "draft" })
  );
  await assert.rejects(() => execute(1, 1, "unsupported", {}));
  await execute(1, 1, "create_appointment", {
    title: "Meeting",
    startDatetime: future,
    scheduleId: 20,
    contactId: 20
  });
  const appointment = events.find(e => e.kind === "appointment").args[0];
  assert.equal(appointment.companyId, 1);
  assert.equal(appointment.createdByUserId, 1);
  assert.equal(appointment.scheduleId, 20);
  await assert.rejects(() =>
    execute(1, 1, "create_appointment", {
      title: "Foreign",
      startDatetime: future,
      scheduleId: 99
    })
  );
  await execute(1, 1, "create_social_post", {
    content: "Draft",
    publishMode: "draft"
  });
  assert.equal(events.find(e => e.name === "SocialPost").data.status, "draft");
  await execute(1, 1, "create_social_post", {
    content: "Publish",
    publishMode: "now",
    accountIds: ["own-account"]
  });
  assert(events.some(e => e.kind === "social"));
  const before = events.length;
  await assert.rejects(() =>
    execute(1, 1, "create_social_post", {
      content: "Foreign",
      publishMode: "now",
      accountIds: ["other-account"]
    })
  );
  assert.equal(events.length, before);
  await execute(1, 1, "create_campaign_draft", {
    name: "Campaign",
    message: "Hello",
    contactListId: 20,
    whatsappId: 20,
    scheduledAt: future
  });
  const campaign = events.find(e => e.name === "Campaign").data;
  assert.equal(campaign.userId, 1);
  assert.equal(campaign.companyId, 1);
  assert.equal(campaign.status, "PROGRAMADA");
  await assert.rejects(() =>
    execute(1, 1, "create_campaign_draft", {
      name: "Campaign",
      message: "Hello",
      contactListId: 99
    })
  );
  await execute(1, 1, "send_whatsapp_message", {
    number: "5511999999999",
    message: "Hello",
    whatsappId: 20
  });
  assert.equal(events.find(e => e.kind === "whatsapp").args[1].companyId, 1);
  assert(
    await validateCompanyAction(1, 1, "create_social_post", {
      content: "Draft",
      publishMode: "draft"
    })
  );
  const { proposeAction, approveAction } = moduleContext.exports;
  const proposed = await proposeAction({
    companyId: 1,
    userId: 1,
    conversationId: 50,
    type: "create_social_post",
    payload: { content: "Existing Copilot flow", publishMode: "draft" }
  });
  assert.equal(
    proposed.status,
    "pending",
    "Original Copilot must still require approval"
  );
  const approved = await approveAction(1, 1, proposed.id, "admin");
  assert.equal(approved.status, "executed");
  assert.equal(approved.result.postId, 100);
  console.log(
    "Shared Copilot actions: PASS — authorization, appointment, social draft/publication, campaign scheduling, WhatsApp delivery and foreign-reference rejection; external providers mocked."
  );
}
run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
