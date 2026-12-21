// Verificação isolada: sem banco, serviços externos ou mensagens reais.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const ts = require("typescript");

function load(file, mocks = {}) {
  const filename = path.resolve(__dirname, "../src", file);
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      experimentalDecorators: true
    }
  });
  assert.equal(
    (result.diagnostics || []).filter(
      d => d.category === ts.DiagnosticCategory.Error
    ).length,
    0
  );
  const module = { exports: {} };
  vm.runInNewContext(
    result.outputText,
    {
      module,
      exports: module.exports,
      Buffer,
      process,
      __dirname: path.dirname(filename),
      require: id => (id in mocks ? mocks[id] : require(id))
    },
    { filename }
  );
  return module.exports;
}
class AppError extends Error {}
const strip = value => String(value || "").replace(/:\d+@/, "@");

async function main() {
  const calls = [];
  let response;
  let failure;
  const transport = {
    request: async config => {
      calls.push(config);
      if (failure) throw failure;
      return { data: response };
    },
    get: async (url, config) => {
      calls.push({ method: "get", url, ...config });
      return { data: response };
    },
    post: async (url, data) => {
      calls.push({ method: "post", url, data });
      if (failure) throw failure;
      return { data: response };
    }
  };
  process.env.WACALLS_URL = "http://api.test";
  process.env.WACALLS_API_KEY = "test-key";
  process.env.BACKEND_URL = "https://backend.test";
  const client = load("services/CallProviderServices/WaCallsClient.ts", {
    axios: { create: () => transport },
    "../../errors/AppError": AppError,
    "../../utils/logger": { warn() {} }
  });
  const base = load("services/whatsapp/providers/BaseProvider.ts");
  const provider = load("services/whatsapp/providers/WaCallsProvider.ts", {
    "../../../errors/AppError": AppError,
    "./BaseProvider": base,
    "../../../helpers/normalizeContactNumber": {
      stripCompanionDeviceSuffix: strip
    },
    "../../CallProviderServices/WaCallsClient": {
      ...client,
      waGetSession: async () => ({ paired: true })
    }
  }).WaCallsProvider;
  const channel = new provider({ id: 9, wacallsSessionId: "sid/one" }, 2);
  response = [
    {
      jid: "120363000@g.us",
      name: "Equipe",
      topic: "Avisos",
      participants: [
        { jid: "5511999999999:2@s.whatsapp.net", isSuperAdmin: true },
        { jid: "123456789012345@lid", isAdmin: false }
      ]
    }
  ];
  const groups = await channel.getGroups();
  assert.equal(groups[0].description, "Avisos");
  assert.equal(groups[0].participants[0].admin, "superadmin");
  assert.equal(groups[0].participants[1].id, "123456789012345@lid");
  assert.equal(calls.at(-1).url, "/api/sessions/sid%2Fone/groups");
  response = groups[0].participants;
  assert.equal(
    (await channel.getGroupMembers("120363000"))[0].id,
    "5511999999999@s.whatsapp.net"
  );
  assert.equal(
    calls.at(-1).url,
    "/api/sessions/sid%2Fone/groups/120363000%40g.us/participants"
  );
  await assert.rejects(() => channel.getGroupMetadata("5511@s.whatsapp.net"));
  response = { id: "confirmed-id" };
  const sent = await channel.sendGroupMessage("120363000", {
    text: "Olá",
    mentions: ["123@lid"]
  });
  assert.equal(sent.key.remoteJid, "120363000@g.us");
  assert.equal(sent.key.id, "wacalls:9:confirmed-id");
  assert.equal(calls.at(-1).data.to, "120363000@g.us");
  await channel.sendGroupButtons(
    "120363000",
    "Escolha",
    "",
    [{ id: "a", text: "A" }],
    ["123@lid"]
  );
  assert.equal(calls.at(-1).data.mentions[0], "123@lid");
  response = { ok: true };
  await channel.addMember("120363000", "5511999999999:2@s.whatsapp.net");
  assert.equal(calls.at(-1).method, "post");
  assert.equal(
    calls.at(-1).data.participants[0],
    "5511999999999@s.whatsapp.net"
  );
  response = { link: "https://chat.whatsapp.com/code" };
  assert.equal(await channel.revokeInviteLink("120363000"), response.link);
  response = { jid: "120363000@g.us" };
  await channel.joinGroup("A".repeat(22));
  assert.equal(calls.at(-1).url, "/api/sessions/sid%2Fone/groups/join");
  assert.equal(calls.at(-1).data.code, "A".repeat(22));
  await channel.leaveGroup("120363000@g.us");
  assert.equal(calls.at(-1).url, "/api/sessions/sid%2Fone/groups/120363000%40g.us/leave");
  assert.equal(calls.at(-1).method, "post");
  response = { url: "https://pps.whatsapp.net/group-photo.jpg" };
  assert.equal(await channel.getGroupPictureUrl("120363000@g.us"), response.url);
  assert.equal(calls.at(-1).url, "/api/sessions/sid%2Fone/contacts/120363000%40g.us/picture");
  assert.equal(calls.at(-1).timeout, 5000);
  assert.equal(calls.at(-1).params.preview, true);
  const socketCalls = [];
  const socketProvider = new (class extends base.BaseProvider {})({
    groupAcceptInvite: async code => { socketCalls.push(code); return "120363000@g.us"; },
    groupLeave: async jid => socketCalls.push(jid), user: { id: "5511:2@s.whatsapp.net", lid: "123@lid" },
    profilePictureUrl: async (jid, type, timeout) => { assert.equal(jid, '120363000@g.us'); assert.equal(type, 'preview'); assert.equal(timeout, 5000); return 'https://pps.whatsapp.net/group-photo.jpg'; }
  });
  assert.equal((await socketProvider.joinGroup("A".repeat(22))).jid, "120363000@g.us");
  await socketProvider.leaveGroup("120363000@g.us");
  assert.equal(socketCalls.length, 2);
  assert.equal(socketProvider.getSelfJids().length, 2);
  assert.equal(await socketProvider.getGroupPictureUrl('120363000@g.us'), 'https://pps.whatsapp.net/group-photo.jpg');
  const baileys = load("services/whatsapp/providers/BaileysProvider.ts", {
    "./BaseProvider": base,
    "./HybridSendGuard": { sendWithHybridSessionGuard() { throw Error("No messages expected"); } }
  });
  const types = load("services/whatsapp/providers/GroupProviderType.ts");
  class WhatsMeowStub {}
  const factory = load("services/whatsapp/providers/ProviderFactory.ts", {
    "./BaseProvider": base, "./GroupProviderType": types,
    "./BaileysProvider": baileys, "./WhaileysProvider": { WhaileysProvider: baileys.BaileysProvider },
    "./WaCallsProvider": { WaCallsProvider: provider }, "./WhatsMeowProvider": { WhatsMeowProvider: WhatsMeowStub }
  }).ProviderFactory;
  const legacyCalls = [];
  const socket = {
    groupUpdateSubject: async (jid, subject) => legacyCalls.push([jid, subject]),
    groupAcceptInvite: async code => { legacyCalls.push([code]); return "120363000@g.us"; },
    groupLeave: async jid => legacyCalls.push([jid]),
    groupParticipantsUpdate: async (jid, participants, action) => { legacyCalls.push([jid, action]); return [{ status: "200" }]; }
  };
  for (const version of ["stable", "beta", "baileys"]) {
    const actual = factory.createProvider({ provider: version, channel: "whatsapp" }, socket, 2);
    assert(actual instanceof baileys.BaileysProvider);
    await actual.updateGroupSubject("120363000@g.us", "Nome");
    await actual.joinGroup("A".repeat(22));
    await actual.removeMember("120363000@g.us", "5511999999999@s.whatsapp.net");
    await actual.leaveGroup("120363000@g.us");
  }
  assert.equal(legacyCalls.length, 12);
  assert(factory.createProvider({ provider: "stable", channel: "whatsapp_wacalls" }, null, 2) instanceof provider);
  assert(factory.createProvider({ provider: "beta", channel: "whatsapp_whatsmeow" }, null, 2) instanceof WhatsMeowStub);
  failure = new Error("socket closed");
  const before = calls.length;
  await assert.rejects(() => channel.createGroup("Equipe", []));
  assert.equal(calls.length - before, 1, "POST não deve ser repetido");
  failure = null;
  response = {};
  await assert.rejects(() => channel.getGroups());
  response = { webhook: "https://other.test/webhook" };
  const preserved = calls.length;
  await client.waEnsureGroupWebhook("sid");
  assert.equal(
    calls.length - preserved,
    1,
    "webhook existente deve ser preservado"
  );
  response = { webhook: "" };
  await client.waEnsureGroupWebhook("sid");
  assert.equal(calls.at(-1).method, "post");
  assert.equal(calls.at(-1).data.secret, client.waGroupWebhookSecret("sid"));

  const records = new Map();
  const contacts = [];
  let emitted = 0;
  let receiptQuery;
  let locked = true;
  const mediaWrites = [];
  const protocol = load("helpers/groupProtocolMessage.ts");
  const whatsapp = { id: 9, companyId: 2, allowGroup: true };
  const handler = load(
    "services/CallProviderServices/WaCallsGroupMessageService.ts",
    {
      fs: {
        promises: {
          mkdir: async () => {},
          writeFile: async (...args) => mediaWrites.push(args)
        }
      },
      "../../utils/logger": { info() {}, warn() {} },
      sequelize: { Op: { in: "in" } },
      "../../database": {
        transaction: async fn => fn({}),
        query: async () => [[{ locked }], {}]
      },
      "../../models/Whatsapp": {
        findOne: async ({ where }) =>
          where.wacallsSessionId === "sid" ? whatsapp : null
      },
      "../../models/Message": {
        findOne: async ({ where }) => records.get(where.wid),
        findAll: async query => {
          receiptQuery = query;
          return [{ ack: 2, update: async () => {} }];
        }
      },
      "../../models/Ticket": class Ticket {},
      "../../models/Contact": { findOne: async () => ({ name: "Equipe" }) },
      "../../models/GroupDirectory": { findOne: async () => null },
      "../../libs/socket": {
        getIO: () => ({ of: () => ({ emit: () => emitted++ }) })
      },
      "../ContactServices/CreateOrUpdateContactService": async input => {
        const contact = { ...input, id: contacts.length + 1 };
        contacts.push(contact);
        return contact;
      },
      "../TicketServices/FindOrCreateTicketService": async (...args) => {
        assert.equal(args[3], 2);
        if (args[6]) assert.equal(args[6].isGroup, true);
        assert.equal(args[1].id, whatsapp.id);
        return { id: 77, update: async () => {} };
      },
      "../MessageServices/CreateMessageService": async ({ messageData }) =>
        records.set(messageData.wid, messageData),
      "../../helpers/normalizeContactNumber": {
        stripCompanionDeviceSuffix: strip
      },
      "../../helpers/groupProtocolMessage": protocol,
      "./WaCallsClient": {
        waGroupRequest: async () => ({ name: "Equipe" }),
        waDownloadMessageMedia: async (sid, id) => {
          assert.equal(sid, "sid");
          assert.ok(["image1", "sticker1", "document1"].includes(id));
          return { buffer: Buffer.from("media-bytes"), mimetype: id === "sticker1" ? "image/webp" : id === "document1" ? "application/pdf" : "image/png" };
        }
      }
    }
  ).handleWaCallsGroupEvent;
  const payload = {
    id: "msg1",
    chat: "120363000@g.us",
    sender: "123456789012345@lid",
    senderPhone: "5511999999999",
    pushName: "Ana",
    text: "Olá",
    timestamp: 1700000000000
  };
  await handler("sid", "message", payload);
  await handler("sid", "message", payload);
  assert.equal(records.size, 1, "reentrega deve ser idempotente");
  assert.equal(
    contacts.length,
    2,
    "reentrega não cria outro contato ou ticket"
  );
  assert.equal(contacts[1].number, "5511999999999");
  assert.equal(contacts[1].lid, "123456789012345@lid");
  assert.equal(records.get("wacalls:9:msg1").participant, payload.sender);
  await handler("sid", "message", {
    ...payload,
    id: "msg2",
    senderPhone: undefined
  });
  assert.equal(
    contacts.length,
    3,
    "LID sem PN não pode criar telefone fictício"
  );
  await handler("wrong-session", "message", { ...payload, id: "msg3" });
  await handler("sid", "message", { ...payload, id: "msg3", fromMe: true });
  assert.equal(records.size, 3);
  assert.equal(records.get("wacalls:9:msg3").fromMe, true);
  assert.equal(records.get("wacalls:9:msg3").read, true);
  assert.equal(records.get("wacalls:9:msg3").body, "Olá");
  await handler("sid", "message", { ...payload, id: "msg3", fromMe: true });
  assert.equal(
    records.size,
    3,
    "eco de saída não pode duplicar envio do celular ou painel"
  );
  const privatePayload = { ...payload, id: "private1", chat: "5511999999999@s.whatsapp.net" };
  whatsapp.allowGroup = false;
  const privateBefore = records.size;
  await handler("sid", "message", privatePayload);
  await handler("sid", "message", privatePayload);
  assert.equal(records.size, privateBefore + 1, "private ingestion does not depend on allowGroup and retries deduplicate");
  assert.equal(records.get("wacalls:9:private1").remoteJid, privatePayload.chat);
  assert.equal(contacts.at(-1).isGroup, false);
  assert.equal(contacts.at(-1).number, "5511999999999");
  records.set("same-provider-id", { ticketId: 999, body: "official connection" });
  await handler("sid", "message", { ...privatePayload, id: "same-provider-id" });
  assert.ok(records.has("wacalls:9:same-provider-id"), "another provider's raw id cannot suppress this connection");
  whatsapp.id = 10;
  await handler("sid", "message", privatePayload);
  assert.ok(records.has("wacalls:10:private1"), "same message id on a second connection remains independent");
  whatsapp.id = 9;
  const unmappedBefore = records.size;
  await handler("sid", "message", { ...privatePayload, id: "unmapped-lid", chat: "987654321012345@lid", senderPhone: "", fromMe: true });
  assert.equal(records.size, unmappedBefore + 1, "LID-only first contact is persisted without inventing a phone");
  assert.equal(contacts.at(-1).number, "");
  assert.equal(contacts.at(-1).remoteJid, "987654321012345@lid");
  assert.equal(contacts.at(-1).addressingMode, "lid");
  await handler("sid", "message", { ...privatePayload, id: "private-lid", chat: "987654321012345@lid" });
  assert.equal(contacts.at(-1).lid, "987654321012345@lid");
  assert.equal(contacts.at(-1).number, "5511999999999", "LID must resolve to real inbound senderPhone");
  await handler("sid", "message", { ...privatePayload, id: "private-echo", fromMe: true, senderPhone: "5599888888888" });
  assert.equal(contacts.at(-1).number, "5511999999999", "outbound identity is chat recipient, not ourselves");
  const beforeBlocked = records.size;
  await handler("sid", "message", { ...payload, id: "blocked-group" });
  await handler("sid", "message", { ...privatePayload, chat: "status@broadcast", id: "status" });
  assert.equal(records.size, beforeBlocked, "group policy and unsupported broadcast are preserved");
  await handler("sid", "receipt", { chat: privatePayload.chat, type: "read", ids: ["private-echo"] });
  assert.equal(receiptQuery.include[0].where.whatsappId, 9, "private ack remains connection scoped");
  emitted = 0;
  whatsapp.allowGroup = true;
  locked = false;
  await assert.rejects(() =>
    handler("sid", "message", { ...payload, id: "busy" })
  );
  locked = true;
  await handler("sid", "message", {
    ...payload,
    id: "image1",
    text: "Foto",
    raw: { imageMessage: { caption: "Foto" } }
  });
  assert.equal(mediaWrites.length, 1);
  assert.equal(records.get("wacalls:9:image1").mediaType, "image");
  assert.ok(records.get("wacalls:9:image1").mediaUrl.endsWith(".png"));
  await handler("sid", "message", {
    ...payload,
    id: "image1",
    raw: { imageMessage: {} }
  });
  assert.equal(
    mediaWrites.length,
    1,
    "reentrega não baixa nem escreve a mídia novamente"
  );
  await handler("sid", "message", { ...payload, id: "sticker1", text: "", raw: { stickerMessage: {} } });
  const sticker = records.get("wacalls:9:sticker1");
  assert.equal(sticker.mediaType, "image", "chat preserves existing WebP image renderer");
  assert.equal(JSON.parse(sticker.dataJson).groupBotType, "sticker", "moderation preserves real protocol sticker category");
  await handler("sid", "message", { ...payload, id: "document1", text: "", raw: { documentMessage: {} } });
  assert.equal(records.get("wacalls:9:document1").mediaType, "application");
  assert.equal(JSON.parse(records.get("wacalls:9:document1").dataJson).groupBotType, "document");
  await handler("sid", "message", { ...payload, id: "poll1", text: "", raw: { pollCreationMessageV3: {} } });
  assert.equal(JSON.parse(records.get("wacalls:9:poll1").dataJson).groupBotType, "poll");
  assert.ok(records.get("wacalls:9:poll1").body, "protocol-only messages are persisted for moderation");
  assert.equal(protocol.groupProtocolMessageKind({ conversation: "stickerMessage" }), null, "captions never invent a category");
  assert.equal(protocol.groupProtocolMessageKind({ ephemeralMessage: { message: { stickerMessage: {} } } }), "sticker");
  await handler("sid", "receipt", {
    chat: payload.chat,
    type: "read",
    ids: ["sent-id"]
  });
  assert.equal(receiptQuery.include[0].where.whatsappId, 9);
  assert.equal(receiptQuery.where.companyId, 2);
  assert.equal(emitted, 1);
  await handler("sid", "receipt", {
    chat: payload.chat,
    type: "delivered",
    ids: ["sent-id"]
  });
  assert.equal(
    emitted,
    1,
    "ack não deve regredir ou emitir atualização repetida"
  );
  const beforeEcho = records.size;
  records.set(sent.key.id, { fromMe: true, body: "Painel" });
  await handler("sid", "message", { ...payload, id: "confirmed-id", fromMe: true });
  assert.equal(records.size, beforeEcho + 1, "eco de envio confirmado não pode criar segunda mensagem");
  records.set("legacy-id", { fromMe: true, body: "Painel antigo" });
  await handler("sid", "message", { ...payload, id: "legacy-id", fromMe: true });
  assert.equal(records.size, beforeEcho + 2, "eco de envio com ID antigo também não pode duplicar");

  let listRequests = 0;
  let participantRequests = 0;
  let syncedGroups = 0;
  const connection = {
    id: 9,
    companyId: 2,
    provider: "wacalls",
    channel: "whatsapp_wacalls",
    status: "CONNECTED"
  };
  const snapshot = Array.from({ length: 207 }, (_, index) => ({
    id: `${120363000 + index}@g.us`,
    subject: `Grupo ${index}`,
    participants: [{ id: "5511999999999@s.whatsapp.net", admin: "admin" }],
    memberCount: 1
  }));
  const sync = load("services/GroupManagementServices/GroupSyncService.ts", {
    sequelize: { Op: { in: "in", notIn: "notIn" } },
    "../../models/Whatsapp": { findAll: async () => [connection] },
    "../../models/GroupDirectory": {
      findOne: async () => null,
      findAll: async () => [],
      create: async data => ({ ...data, id: ++syncedGroups })
    },
    "../../models/GroupMember": {
      destroy: async () => {},
      bulkCreate: async () => {}
    },
    "../../libs/wbot": {
      getWbot: () => {
        throw new Error("Não deve abrir socket Baileys");
      }
    },
    "../../utils/logger": { warn() {} },
    "../whatsapp/providers/ProviderFactory": {
      ProviderFactory: {
        createProvider: () => ({
          getGroups: async () => {
            listRequests++;
            return snapshot;
          },
          getGroupMembers: async () => {
            participantRequests++;
            throw new Error("429: rate-overlimit");
          }
        })
      }
    },
    "../FlowBuilderService/FlowTriggerPayloads": {
      dispatchGroupFlowTrigger() {}
    }
  }).syncCompanyGroups;
  const results = await Promise.all([
    sync({ companyId: 2, whatsappIds: [9] }),
    sync({ companyId: 2, whatsappIds: [9] })
  ]);
  assert.equal(
    listRequests,
    1,
    "sincronizações simultâneas devem compartilhar a consulta"
  );
  assert.equal(
    participantRequests,
    0,
    "snapshot completo dispensa consultas por grupo"
  );
  assert.equal(syncedGroups, 207);
  assert.ok(
    results.every(
      result =>
        result.groupsSynced === 207 &&
        result.membersSynced === 207 &&
        !result.failures.length
    )
  );

  const ticketSource = fs.readFileSync(
    path.resolve(
      __dirname,
      "../../frontend/src/components/TicketsListCustom/index.js"
    ),
    "utf8"
  );
  const filterStart = ticketSource.indexOf(
    "const shouldUpdateTicket = ticket => {"
  );
  const filterEnd = ticketSource.indexOf(
    "const notBelongsToUserQueues",
    filterStart
  );
  const ticketFilter = vm.runInNewContext(
    `(() => { ${ticketSource.slice(
      filterStart,
      filterEnd
    )}; return shouldUpdateTicket; })()`,
    {
      status: "group",
      user: { id: 2, allowGroup: true },
      showTicketWithoutQueue: false,
      selectedQueueIds: [],
      showAll: false
    }
  );
  assert.equal(
    ticketFilter({
      isGroup: true,
      status: "group",
      queueId: null,
      userId: null
    }),
    true,
    "mensagem nova de grupo deve aparecer sem exigir fila de conversa privada"
  );

  let savedSettings;
  const updateChannel = load(
    "services/WhatsappService/UpdateWhatsAppService.ts",
    {
      "../../errors/AppError": AppError,
      "../../models/Whatsapp": {
        findOne: async () => {
          throw new Error("Não alterar conexão padrão nesta edição");
        }
      },
      "./ShowWhatsAppService": async (id, companyId) => {
        assert.equal(id, "9");
        assert.equal(companyId, 2);
        return {
          channel: "whatsapp_wacalls",
          update: async fields => {
            savedSettings = fields;
          }
        };
      },
      "./AssociateWhatsappQueue": async () => {}
    }
  ).default;
  await updateChannel({
    whatsappId: "9",
    companyId: 2,
    whatsappData: {
      name: "Wilmer",
      allowGroup: true,
      groupAsTicket: "disabled",
      status: "qrcode",
      session: "ignored",
      isDefault: true
    }
  });
  assert.deepEqual(Object.keys(savedSettings).sort(), [
    "allowGroup",
    "groupAsTicket",
    "name"
  ]);
  await assert.rejects(() =>
    updateChannel({
      whatsappId: "9",
      companyId: 2,
      whatsappData: { allowGroup: "yes" }
    })
  );

  let route;
  let handled = 0;
  let handlerFailure = false;
  load("routes/wacallsGroupWebhookRoutes.ts", {
    express: {
      Router: () => ({
        post: (_path, fn) => {
          route = fn;
        }
      })
    },
    "../services/CallProviderServices/WaCallsClient": client,
    "../services/CallProviderServices/WaCallsGroupMessageService": {
      handleWaCallsGroupEvent: async () => {
        if (handlerFailure) throw new Error();
        handled++;
      }
    },
    "../utils/logger": { warn() {} }
  });
  const body = { session: "sid", event: "message", data: payload };
  const rawBody = JSON.stringify(body);
  const signature =
    "sha256=" +
    crypto
      .createHmac("sha256", client.waGroupWebhookSecret("sid"))
      .update(rawBody)
      .digest("hex");
  let status;
  const res = {
    status: code => {
      status = code;
      return res;
    },
    json: () => res
  };
  await route(
    { body, rawBody, headers: { "x-webhook-signature": signature } },
    res
  );
  assert.equal(status, 200);
  assert.equal(handled, 1);
  await route(
    {
      body,
      rawBody: rawBody + " ",
      headers: { "x-webhook-signature": signature }
    },
    res
  );
  assert.equal(status, 401);
  assert.equal(handled, 1);
  await route({ body, rawBody, headers: {} }, res);
  assert.equal(status, 401);
  handlerFailure = true;
  await route(
    { body, rawBody, headers: { "x-webhook-signature": signature } },
    res
  );
  assert.equal(status, 503, "falha de persistência deve pedir reentrega");
  console.log(
    "AstraCalls groups: consulta, envio, gestão, webhook, identidade, duplicações e receipts passaram."
  );
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
