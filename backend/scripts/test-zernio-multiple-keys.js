// Isolated contract checks: no real API calls, database or outgoing messages.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");

function load(file, mocks) {
  const filename = path.resolve(__dirname, "../src", file);
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  });
  assert.equal((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const module = { exports: {} };
  vm.runInNewContext(result.outputText, {
    module, exports: module.exports, process, Buffer, URL, console,
    require: id => id in mocks ? mocks[id] : require(id)
  }, { filename });
  return module.exports;
}
class AppError extends Error {}
const logger = { info() {}, warn() {}, error() {} };
const matches = (item, where) => Object.entries(where).every(([key, value]) => item[key] === value);
function row(data) { return { ...data, async reload() { return this; }, async update(values) { Object.assign(this, values); return this; } }; }

async function main() {
  const settings = [row({ id: 1, companyId: 154, active: true, apiKey: "test-key-a", zernioProfileId: "profile-a", channels: ["instagram", "facebook"], accountLimit: 2, channelLimits: {} })];
  const model = {
    findOne: async ({ where }) => settings.find(item => matches(item, where)) || null,
    findAll: async ({ where } = {}) => settings.filter(item => !where || matches(item, where)),
    create: async data => { const item = row({ id: settings.length + 1, ...data }); settings.push(item); return item; }
  };
  const connections = [];
  const Whatsapp = {
    findOne: async ({ where }) => connections.find(item => matches(item, where)) || null,
    findAll: async ({ where }) => connections.filter(item => matches(item, where)),
    count: async ({ where }) => connections.filter(item => matches(item, where)).length,
    create: async data => { const item = row({ id: connections.length + 1, ...data }); connections.push(item); return item; }
  };
  const calls = [];
  let failKey;
  const remote = {
    "test-key-a": [{ id: "ig-a", platform: "instagram", username: "first" }, { id: "fb-a", platform: "facebook" }],
    "test-key-b": [{ id: "ig-b", platform: "instagram", username: "second" }]
  };
  const axios = {
    create: options => {
      const key = options.headers.Authorization.slice(7);
      return {
        get: async (url, config) => {
          calls.push({ key, url, config });
          if (failKey === key) throw new Error("API unavailable");
          if (url === "/accounts") return { data: { accounts: remote[key] || [] } };
          if (url.startsWith("/connect/")) return { data: { authUrl: "https://oauth.test/connect" } };
          return { data: {} };
        },
        delete: async url => { calls.push({ key, url }); remote[key] = remote[key].filter(a => !url.endsWith(a.id)); return { data: {} }; }
      };
    },
    post: async (url, payload, config) => {
      calls.push({ key: config.headers.Authorization.slice(7), url, payload });
      return { data: { data: url.includes("/inbox/comments/") ? { commentId: "own-reply" } : { messageId: "sent-message" } } };
    }
  };
  const zernio = load("services/ChannelHubService/ZernioService.ts", {
    axios, "../../models/CompanyChannelHubSetting": model, "../../models/Whatsapp": Whatsapp,
    "../../errors/AppError": AppError, "../../utils/logger": logger
  });
  const sync = load("services/ChannelHubService/SyncHubConnectionsService.ts", {
    "./ZernioService": zernio, "../../models/Whatsapp": Whatsapp, "../../utils/logger": logger
  });
  const controllerMocks = {
    axios, "@sentry/node": {}, "../errors/AppError": AppError,
    "../models/User": { findByPk: async () => ({ super: true }) },
    "../models/Company": { findByPk: async id => ({ id, plan: { useApiCanais: true } }) },
    "../models/Plan": {}, "../models/Setting": {}, "../models/CompanyChannelHubSetting": model,
    "../models/ZernioWebhookEvent": {}, "../models/Message": {}, "../models/Ticket": {},
    "../models/Whatsapp": Whatsapp, "../libs/socket": { getIO: () => ({ of: () => ({ emit() {} }) }) },
    "../services/ChannelHubService/ZernioService": zernio,
    "../services/ChannelHubService/SyncHubConnectionsService": sync,
    "../services/ChannelHubService/ZernioMediaService": {},
    "../services/ChannelHubService/ProcessZernioWebhookEvent": {}
  };
  const controller = load("controllers/ChannelHubController.ts", controllerMocks);
  const req = body => ({ user: { id: 1, companyId: 154 }, body, params: {} });
  const res = { status() { return this; }, json(data) { this.data = data; return this; } };

  await controller.adminUpsert(req({ companyId: 154, apiKey: "test-key-b", channels: ["instagram", "tiktok"] }), res);
  assert.equal(settings.length, 2);
  assert.equal(settings[0].apiKey, "test-key-a");
  assert.deepEqual(settings[0].channels, ["instagram", "facebook"]);
  settings[1].zernioProfileId = "profile-b";
  assert.equal(settings[1].accountLimit, 2);
  await controller.adminUpsert(req({ id: 2, companyId: 154, apiKey: "****", channels: ["instagram", "tiktok"], channelLimits: { tiktok: 1 } }), res);
  assert.equal(settings[1].apiKey, "test-key-b");
  await assert.rejects(() => controller.adminUpsert(req({ companyId: 154, apiKey: "test-key-a" }), res), /já está cadastrada/);
  await assert.rejects(() => controller.adminUpsert(req({ id: 1, companyId: 999, apiKey: "****" }), res), /não encontrada/);
  await assert.rejects(() => controller.adminUpsert(req({ id: 1, companyId: 154, apiKey: "new-key" }), res), /nova configuração/);

  await controller.myChannels(req({}), res);
  assert.equal(res.data.accountLimit, 4);
  assert.equal(res.data.accounts.length, 3);
  assert.deepEqual(Array.from(res.data.channels).sort(), ["facebook", "instagram", "tiktok"]);
  assert.equal(res.data.channelUsage.find(item => item.channel === "instagram").used, 2);
  assert.equal(res.data.channelUsage.find(item => item.channel === "instagram").canConnect, true);
  await controller.connectLink(req({ platform: "tiktok" }), res);
  assert.equal(calls.at(-1).key, "test-key-b");
  assert.equal(calls.at(-1).url, "/connect/tiktok");
  await assert.rejects(() => controller.connectLink(req({ platform: "tiktok", settingId: 1 }), res), /não está liberado/);
  await assert.rejects(() => controller.connectLink(req({ platform: "instagram", settingId: 1 }), res), /atingido/);
  await assert.rejects(() => controller.connectLink(req({ platform: "instagram", settingId: 99 }), res), /não configurada/);
  await sync.syncHubConnections(154);
  await sync.syncHubConnections(154);
  await controller.syncConnections(req({}), res);
  assert.equal(res.data.synced, 3);
  assert.equal(connections.length, 3);
  assert.equal(connections.find(item => item.zernioAccountId === "ig-a").channelHubSettingId, 1);
  assert.equal(connections.find(item => item.zernioAccountId === "ig-b").channelHubSettingId, 2);
  assert.equal((await zernio.getAccountHubSetting(154, "ig-b")).id, 2);
  await assert.rejects(() => zernio.getAccountHubSetting(999, "ig-b"), /não pertence/);
  settings[1].active = false;
  await assert.rejects(() => zernio.getAccountHubSetting(154, "ig-b"), /inativa/);
  settings[1].active = true;
  failKey = "test-key-b";
  await controller.myChannels(req({}), res);
  assert.equal(res.data.configurations[1].available, false);
  assert.equal(res.data.channelUsage.find(item => item.channel === "tiktok").canConnect, false);
  failKey = null;

  let latest = { threadId: "conversation-b" };
  const saved = [];
  const sender = load("services/ChannelHubService/SendZernioMessageService.ts", {
    axios, "./ZernioService": zernio, "../../errors/AppError": AppError,
    "../../models/Contact": {}, "../../models/Message": { findOne: async () => latest },
    "../../models/Ticket": {}, "../../models/Whatsapp": Whatsapp,
    "../MessageServices/CreateMessageService": async ({ messageData }) => { saved.push(messageData); return messageData; },
    "./ZernioCommentAutomationService": { sendPrivateReplyToComment: async () => { throw new Error("TikTok must not use private replies"); } }
  });
  const connection = connections.find(item => item.zernioAccountId === "ig-b");
  const ticket = { id: 5, update: async () => {} }, contact = { id: 8 };
  await sender.SendZernioTextMessageService({ connection, ticket, contact, body: "reply" });
  assert.equal(calls.at(-1).key, "test-key-b");
  assert.equal(calls.at(-1).payload.accountId, "ig-b");
  connection.channel = "tiktok";
  await assert.rejects(() => sender.SendZernioTextMessageService({ connection, ticket, contact, body: "a".repeat(6001) }), /6.000/);
  const media = { originalname: "image.png", filename: "image.png", mimetype: "image/png", size: 1024 };
  process.env.BACKEND_URL = "https://backend.test";
  await assert.rejects(() => sender.SendZernioMediaMessageService({ connection, ticket, contact, media, body: "caption" }), /separadas/);
  await assert.rejects(() => sender.SendZernioMediaMessageService({ connection, ticket, contact, media: { ...media, size: 4 * 1024 * 1024 }, body: "" }), /3 MB/);
  await sender.SendZernioMediaMessageService({ connection, ticket, contact, media, body: "" });
  assert.equal(calls.at(-1).payload.attachmentType, "image");
  assert.equal(calls.at(-1).payload.message, undefined);
  latest = { dataJson: JSON.stringify({ zernioComment: { commentId: "comment-1", platformPostId: "post-1" } }) };
  await sender.SendZernioTextMessageService({ connection, ticket, contact, body: "public reply" });
  assert.equal(calls.at(-1).url.endsWith("/inbox/comments/post-1"), true);
  assert.equal(calls.at(-1).payload.commentId, "comment-1");
  assert.equal(saved.at(-1).threadId, undefined);
  assert.equal(saved.at(-1).wid, "own-reply");

  // Exercise the actual HTTP dispatch, not only the sender service.
  const noopModule = new Proxy(function () {}, { get: (_target, key) => key === "__esModule" ? false : function () {} });
  const controllerSource = fs.readFileSync(path.resolve(__dirname, "../src/controllers/MessageController.ts"), "utf8");
  const sourceAst = ts.createSourceFile("MessageController.ts", controllerSource, ts.ScriptTarget.ES2020, true);
  const messageMocks = {};
  sourceAst.statements.filter(ts.isImportDeclaration).forEach(node => { messageMocks[node.moduleSpecifier.text] = noopModule; });
  const sendingTicket = { ...ticket, channel: "tiktok", status: "open", whatsapp: connection, contact, webhookDisabled: true };
  Object.assign(messageMocks, {
    fs, path, "../utils/logger": logger, "../errors/AppError": AppError,
    "../services/TicketServices/ShowTicketService": async () => sendingTicket,
    "../services/ChannelHubService/SendZernioMessageService": sender,
    "../libs/socket": { getIO: () => ({ of: () => ({ emit() {} }) }) }
  });
  const messagesController = load("controllers/MessageController.ts", messageMocks);
  const httpRes = { ...res, send() { return this; } };
  latest = { threadId: "conversation-b" };
  await messagesController.store({ ...req({ body: "HTTP TikTok reply" }), params: { ticketId: 5 } }, httpRes);
  assert.equal(calls.at(-1).payload.message, "HTTP TikTok reply");
  assert.equal(calls.at(-1).key, "test-key-b");
  await messagesController.store({ ...req({ body: "" }), files: [{ ...media, path: "file-not-present.png" }], params: { ticketId: 5 } }, httpRes);
  assert.equal(calls.at(-1).payload.attachmentType, "image");

  const incoming = [];
  let echo = null;
  const normalizer = load("services/ChannelHubService/ZernioMessageNormalizer.ts", {});
  const processor = load("services/ChannelHubService/ProcessZernioWebhookEvent.ts", {
    "../../helpers/contactPictureUrl": load("helpers/contactPictureUrl.ts", {}),
    axios: { ...axios, get: async (_url, config) => { calls.push({ key: config.headers.Authorization.slice(7) }); return { data: {} }; } },
    "./ZernioService": zernio, "../../models/CompanyChannelHubSetting": model,
    "../../models/Contact": { findOne: async () => null, create: async data => row({ id: 8, ...data }) },
    "../../models/Message": { findOne: async () => echo }, "../../models/Whatsapp": Whatsapp,
    "../../models/ZernioWebhookEvent": {}, "../../utils/logger": logger,
    "../MessageServices/CreateMessageService": async ({ messageData }) => { incoming.push(messageData); return { id: 9, ...messageData }; },
    "../../HubEcosystem/services/CreateOrUpdateTicketService": async () => ({ id: 5, imported: true }),
    "../WebhookDispatch/WebhookDispatchService": { dispatch: async () => {} },
    "../AiActionsServices/CheckInternalAiGateService": {},
    "./ZernioMessageNormalizer": normalizer, "./ZernioMediaService": {}
  });
  const event = row({ event: "message.received", profileId: "profile-b", accountId: "ig-b", payload: {
    account: { platform: "tiktok" }, message: { id: "incoming-b", conversationId: "conversation-b", text: "TikTok reply", sender: { id: "visitor", name: "Visitor" } }
  } });
  await processor.processZernioWebhookEvent(event);
  assert.equal(event.status, "processed");
  const originalPayload = event.payload;
  echo = { fromMe: true };
  event.event = "comment.received";
  event.profileId = "profile-b";
  event.payload = { account: { platform: "tiktok" }, comment: { id: "own-reply", platformPostId: "post-1", text: "Our reply", author: { id: "business-author" } } };
  const countBeforeEcho = incoming.length;
  await processor.processZernioWebhookEvent(event);
  assert.equal(event.status, "ignored");
  assert.equal(incoming.length, countBeforeEcho);
  assert.equal(incoming.at(-1).channel, "tiktok");
  assert.equal(incoming.at(-1).body, "TikTok reply");
  assert.equal(connection.channelHubSettingId, 2);
  assert.equal(calls.at(-1).key, "test-key-b");
  echo = null;
  event.event = "message.received";
  event.payload = originalPayload;
  event.profileId = null;
  await processor.processZernioWebhookEvent(event);
  assert.equal(event.status, "processed");

  const migrations = [];
  const migration = load("database/migrations/20261009120000-multiple-channel-hub-credentials.ts", {});
  const database = { sequelize: { transaction: async action => action("transaction"), query: async (sql, options) => { assert.equal(options.transaction, "transaction"); migrations.push(sql); } } };
  await migration.up(database);
  assert(migrations[0].includes('DROP CONSTRAINT IF EXISTS "company_channel_hub_settings_companyId_key"'));
  assert(migrations[0].includes('ON DELETE SET NULL'));
  assert(migrations[0].includes('"channelHubSettingId" = s.id'));
  assert(!/DELETE FROM|DROP TABLE/i.test(migrations[0]));

  await controller.disconnect(req({ accountId: "ig-b" }), res);
  assert.equal(calls.at(-1).key, "test-key-b");
  assert.equal(connection.status, "DISCONNECTED");
  assert.equal(connections.find(item => item.zernioAccountId === "ig-a").status, "CONNECTED");
  assert.equal(connections.length, 3);
  console.log("Zernio: multiple credentials, tenant isolation, quotas, OAuth TikTok, account routing, sync, disconnect and TikTok text/image/comment contracts passed.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
