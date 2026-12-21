/* Focused checks of real services/controllers, with isolated DB and provider boundaries. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const ts = require("../node_modules/typescript");
const { Op, QueryTypes } = require("../node_modules/sequelize");
const root = path.resolve(__dirname, "../src");
const events = new Map(),
  sent = [],
  removed = [],
  logs = [],
  leads = [];
let config = null,
  lastDestroy,
  lastTemplate;
let aiPlan = null, aiCalls = 0;
const toolCalls = [];
const group = {
  id: 12,
  companyId: 1,
  whatsappId: 8,
  groupJid: "123@g.us",
  subject: "Grupo teste",
  memberCount: 2,
  update: async (values) => Object.assign(group, values)
};
const contacts = {
  2: {
    id: 2,
    companyId: 1,
    number: "5577999999999",
    name: "Admin",
    isGroup: false
  },
  3: {
    id: 3,
    companyId: 1,
    number: "5577888888888",
    name: "Visitante",
    isGroup: false
  },
  4: {
    id: 4,
    companyId: 1,
    number: "123",
    remoteJid: "123@g.us",
    isGroup: true
  }
};
const connection = {
  id: 8,
  companyId: 1,
  provider: "wacalls",
  channel: "whatsapp_wacalls",
  number: "5577777777777",
  name: "Teste",
  status: "CONNECTED"
};
const provider = {
  sendMessage: async (to, content) => sent.push({ to, content }),
  sendGroupMessage: async (to, content) => sent.push({ to, content }),
  removeMember: async (...args) => removed.push(args),
  getGroupMembers: async () => [{ id: "5577888888888@s.whatsapp.net" }],
  updateGroupSubject: async (_, text) => {
    group.subject = text;
  },
  updateGroupDescription: async () => undefined
};
const db = {
  transaction: async (callback) => callback({}),
  query: async (text, { replacements: p }) => {
    const sql = text.replace(/\s+/g, " ").trim();
    if (sql.startsWith("SELECT * FROM group_control_settings"))
      return config && p.companyId === config.company_id ? [config] : [];
    if (sql.startsWith("UPDATE group_control_settings SET enabled=false")) {
      if (!config || p.companyId !== config.company_id || p.whatsappId !== config.whatsapp_id) return [];
      config.enabled = false;
      return [{ ...config }];
    }
    if (sql.startsWith("INSERT INTO group_control_settings")) {
      config = {
        company_id: p.companyId,
        whatsapp_id: p.whatsapp_id,
        owner_id: p.actorId,
        enabled: p.enabled,
        allowed_numbers: JSON.parse(p.numbers),
        group_ids: JSON.parse(p.groups),
        allow_changes: p.allow_changes,
        welcome_text: p.welcome_text,
        capture_leads: p.capture_leads,
        replies: JSON.parse(p.replies),
        options: JSON.parse(p.optionsJson || '{}')
      };
      return [{ company_id: p.companyId }];
    }
    if (
      sql.startsWith(
        "UPDATE group_control_events SET consumed=true WHERE company_id"
      )
    ) {
      if (!p.token) {
        for (const value of events.values())
          if (value.companyId === p.companyId && value.token)
            value.consumed = true;
        return [];
      }
      const value = [...events.values()].find(
        (item) =>
          item.companyId === p.companyId &&
          item.whatsappId === p.whatsappId &&
          item.sender === p.sender &&
          item.token === p.token &&
          !item.consumed
      );
      if (!value || value.expired) return [];
      value.consumed = true;
      return [{ payload: value.payload }];
    }
    if (sql.startsWith("DELETE FROM group_control_events")) return [];
    if (sql.startsWith("SELECT event_key FROM group_control_events"))
      return events.has(p.eventKey) ? [{ event_key: p.eventKey }] : [];
    if (sql.startsWith("INSERT INTO group_control_events")) {
      if (events.has(p.eventKey)) return [];
      events.set(p.eventKey, {
        ...p,
        kind: p.kind || "first-contact",
        consumed: false
      });
      return [{ event_key: p.eventKey }];
    }
    if (sql.startsWith("UPDATE group_control_events SET token")) {
      Object.assign(events.get(p.eventKey), {
        token: p.token,
        payload: JSON.parse(p.payload)
      });
      return [];
    }
    if (sql.startsWith("SELECT count(*)"))
      return [
        {
          total: [...events.values()].filter(
            (item) =>
              item.kind ===
                (sql.includes("kind='member'") ? "member" : "command") &&
              item.companyId === p.companyId &&
              item.sender === p.sender
          ).length
        }
      ];
    throw new Error("Unmodeled SQL: " + sql);
  }
};
const modelFor = (name) => ({
  findOne: async ({ where }) => {
    if (name === "User")
      return where.companyId === 1 && where.id === 1 ? { id: 1 } : null;
    if (name === "Company")
      return where.id === 1 ? { id: 1, status: true } : null;
    if (name === "Whatsapp")
      return where.id === 8 && where.companyId === 1 ? connection : null;
    if (name === "Contact") {
      const contact = contacts[where.id];
      return contact &&
        contact.companyId === where.companyId &&
        (where.isGroup === undefined || where.isGroup === contact.isGroup)
        ? contact
        : null;
    }
    if (name === "GroupDirectory")
      return where.companyId === 1 &&
        where.whatsappId === 8 &&
        where.groupJid === group.groupJid
        ? group
        : null;
    if (name === "GroupTemplate")
      return where.companyId === 1 && Number(where.id) === 5
        ? {
            update: async (values) => {
              lastTemplate = values;
            },
            destroy: async () => undefined
          }
        : null;
    return null;
  },
  findAll: async ({ where }) =>
    name === "GroupDirectory" && where.companyId === 1 && where.whatsappId === 8
      ? [group]
      : [],
  destroy: async (options) => {
    lastDestroy = options;
    return 1;
  },
  create: async (values) => {
    if (name === "GroupCampaignLog") logs.push(values);
    else if (name === "GroupTemplate") lastTemplate = values;
    return values;
  }
});
const cache = new Map();
function load(relative) {
  const filename = path.join(root, relative);
  if (cache.has(filename)) return cache.get(filename);
  const module = { exports: {} };
  const mock = (name) => {
    if (name === "crypto") return require("crypto");
    if (name === "path") return path;
    if (name === "sequelize") return { Op, QueryTypes };
    if (name.endsWith("/database")) return { default: db, __esModule: true };
    if (name.endsWith("/errors/AppError")) return load("errors/AppError.ts");
    if (name.includes("/models/"))
      return { default: modelFor(name.split("/").pop()), __esModule: true };
    if (name.endsWith("/GroupLibraryService"))
      return load("services/GroupManagementServices/GroupLibraryService.ts");
    if (name.endsWith("/GroupControlBotService"))
      return load("services/GroupManagementServices/GroupControlBotService.ts");
    if (name.endsWith("/GroupBotOptions")) return load("services/GroupManagementServices/GroupBotOptions.ts");
    if (name.endsWith("/GroupProviderType")) return load("services/whatsapp/providers/GroupProviderType.ts");
    if (name.endsWith("/GroupBotParticipantService")) return load("services/GroupManagementServices/GroupBotParticipantService.ts");
    if (name.endsWith("/GroupBotModerationService")) return { moderateGroupMessage: async () => false };
    if (name.endsWith("/GroupBotToolsService")) return { scheduleInput: () => ({}), executeGroupBotTool: async input => { toolCalls.push(input); return input.command === 'agendar' ? 'Agendamento confirmado' : null; } };
    if (name.endsWith("/GroupBotAiService")) return { planGroupBotAction: async () => { aiCalls++; if (!aiPlan) throw Error('AI must be disabled by default'); return aiPlan; } };
    if (name.endsWith("/ProviderFactory"))
      return { ProviderFactory: { createProvider: () => provider } };
    if (name.endsWith("/syncContactToLead"))
      return {
        default: async (values) => leads.push(values),
        __esModule: true
      };
    if (name.endsWith("/wbot"))
      return {
        getWbot: () => {
          throw new Error("HTTP provider must not request socket");
        }
      };
    return { __esModule: true, default: {} };
  };
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  });
  vm.runInNewContext(
    result.outputText,
    {
      require: mock,
      module,
      exports: module.exports,
      console,
      Buffer,
      process
    },
    { filename }
  );
  cache.set(filename, module.exports);
  return module.exports;
}
async function run() {
  const migration = load("database/migrations/20261017120000-group-control-bot.ts").default;
  const ddl = [];
  await migration.up({ sequelize: { transaction: async callback => callback({}), query: async sql => ddl.push(sql) } });
  assert(ddl[0].includes('ALTER COLUMN "campaignId" DROP NOT NULL'), "Bot audit logs must support non-campaign operations");
  assert(ddl[0].includes('REFERENCES "Companies"(id) ON DELETE CASCADE'));
  const library = load(
    "services/GroupManagementServices/GroupLibraryService.ts"
  );
  const bot = load(
    "services/GroupManagementServices/GroupControlBotService.ts"
  );
  const controller = load("controllers/GroupManagementController.ts");
  const botController = load("controllers/GroupControlBotController.ts");
  const response = () => ({
    statusCode: 200,
    body: null,
    status(value) {
      this.statusCode = value;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
    send() {
      return this;
    }
  });
  const template = {
    name: " Teste ",
    messageType: "imagem",
    mediaPath: "media.png",
    mediaName: "Foto.png",
    message: "Oi {{firstName}}",
    buttons: []
  };
  assert.equal(
    library.templateValues({ ...template, id: 99, companyId: 2 }).companyId,
    undefined
  );
  assert.throws(() =>
    library.templateValues({
      ...template,
      mediaPath: "../company2/private.png"
    })
  );
  const request = {
    user: { companyId: 1, id: "1", profile: "admin" },
    body: { ...template, companyId: 2, id: 99 },
    params: { id: "5" }
  };
  await controller.createTemplate(request, response());
  assert.equal(lastTemplate.companyId, 1);
  assert.equal(lastTemplate.id, undefined);
  await controller.updateTemplate(request, response());
  assert.equal(lastTemplate.mediaPath, "media.png");
  assert.equal(lastTemplate.companyId, undefined);
  const missing = response();
  await controller.updateTemplate(
    { ...request, user: { companyId: 2 }, body: template },
    missing
  );
  assert.equal(missing.statusCode, 404);
  await library.deleteHistory(1, [1, 2, 2]);
  assert.equal(lastDestroy.where.companyId, 1);
  assert.equal(lastDestroy.where.id[Op.in].length, 2);
  for (const ids of [[], [0], ["1"], new Array(501).fill(1)])
    await assert.rejects(() => library.deleteHistory(1, ids));
  const denied = response();
  await controller.removeHistory(
    { user: { companyId: 1, profile: "user" }, body: { ids: [1] } },
    denied
  );
  assert.equal(denied.statusCode, 403);
  await assert.rejects(() =>
    botController.show({ user: { profile: "user" } }, response())
  );
  const settings = {
    whatsapp_id: 8,
    enabled: true,
    allowed_numbers: ["+55 (77) 99999-9999"],
    group_ids: [12],
    allow_changes: false,
    welcome_text: "Olá {nome} no {grupo}",
    capture_leads: true,
    replies: [{ keyword: "/menu", text: "1 · Ajuda\n2 · Contato" }]
  };
  assert.throws(() => bot.botConfig({ ...settings, allowed_numbers: [] }));
  assert.throws(() =>
    bot.botConfig({
      ...settings,
      replies: [{ keyword: "/grupo", text: "Proibido" }]
    })
  );
  await assert.rejects(() => bot.saveBot(2, 1, settings));
  await assert.rejects(() =>
    bot.saveBot(1, 1, { ...settings, group_ids: [99] })
  );
  await bot.saveBot(1, 1, settings);
  assert.equal(config.allowed_numbers[0], "5577999999999");
  let sequence = 0;
  const message = (body, options = {}) => ({
    wid: "m" + ++sequence,
    fromMe: false,
    body,
    contactId: 2,
    ticket: { whatsappId: 8, contactId: 2, isGroup: false },
    ...options
  });
  const cmd = message("/grupo");
  await bot.handleBotMessage(cmd, 1);
  assert(sent.at(-1).content.text.includes("Olá, administrador"));
  const sentCount = sent.length;
  await bot.handleBotMessage(cmd, 1);
  assert.equal(
    sent.length,
    sentCount,
    "Duplicate provider event must not reply twice"
  );
  await bot.handleBotMessage(
    message("/grupo", {
      contactId: 3,
      ticket: { whatsappId: 8, contactId: 3, isGroup: false }
    }),
    1
  );
  assert.equal(sent.length, sentCount, "Unlisted sender is ignored");
  await bot.handleBotMessage(message("/grupo"), 2);
  assert.equal(sent.length, sentCount, "Other tenant cannot access bot");
  await bot.handleBotMessage(message("/grupo", { fromMe: true }), 1);
  assert.equal(sent.length, sentCount);
  await bot.handleBotMessage(
    message("/grupo", {
      ticket: { whatsappId: 9, contactId: 2, isGroup: false }
    }),
    1
  );
  assert.equal(sent.length, sentCount);
  const groupMessage = (text) =>
    message(text, {
      contactId: 3,
      ticket: { whatsappId: 8, contactId: 4, isGroup: true }
    });
  await bot.handleBotMessage(
    groupMessage("/grupo remover 12 5577888888888"),
    1
  );
  assert.equal(
    sent.length,
    sentCount + 1,
    "Unauthorized public administrative commands receive only the denial template"
  );
  assert(sent.at(-1).content.text.includes("não tem autorização"));
  await bot.handleBotMessage(groupMessage("/menu"), 1);
  assert.equal(leads.length, 1);
  assert.equal(leads[0].companyId, 1);
  assert.equal(sent.at(-1).to, "123@g.us");
  await bot.handleBotMessage(groupMessage("olá"), 1);
  assert.equal(
    leads.length,
    1,
    "First contact is processed once per participant/group"
  );
  await bot.handleBotMessage(message("/grupo remover 12 5577888888888"), 1);
  assert.equal(removed.length, 0);
  assert(sent.at(-1).content.text.includes("Habilite"));
  await bot.saveBot(1, 1, { ...settings, allow_changes: true });
  await bot.handleBotMessage(message("/grupo remover 12 5577888888888"), 1);
  assert.equal(removed.length, 0);
  let pending = [...events.values()].find(
    (item) => item.token && !item.consumed
  );
  assert(pending);
  await bot.handleBotMessage(message(`/grupo confirmar ${pending.token}`), 1);
  assert.equal(removed.length, 1);
  await bot.handleBotMessage(message(`/grupo confirmar ${pending.token}`), 1);
  assert.equal(removed.length, 1, "Confirmation is single-use");
  await bot.handleBotMessage(message("/grupo remover 12 5577999999999"), 1);
  assert.equal(removed.length, 1, "Admin number is protected");
  await bot.handleBotMessage(message("/grupo remover 12 5577888888888"), 1);
  pending = [...events.values()].find((item) => item.token && !item.consumed);
  await bot.saveBot(1, 1, { ...settings, allow_changes: true });
  await bot.handleBotMessage(message(`/grupo confirmar ${pending.token}`), 1);
  assert.equal(removed.length, 1, "Config changes invalidate confirmations");
  await bot.handleBotMessage(message("/grupo nome 12 Novo nome"), 1);
  assert.equal(group.subject, "Novo nome");
  await bot.handleBotMessage(message("/grupo nome 99 Ataque"), 1);
  assert.equal(group.subject, "Novo nome");
  assert(logs.every((item) => item.companyId === 1));
  await bot.handleBotMessage(message("/grupo remover 12 5577888888888"), 1);
  pending = [...events.values()].find(item => item.token && !item.consumed);
  pending.expired = true;
  await bot.handleBotMessage(message(`/grupo confirmar ${pending.token}`), 1);
  assert.equal(removed.length, 1, "Expired confirmations cannot remove members");
  const beforeLimit = sent.length;
  for (let index = 0; index < 25; index++) await bot.handleBotMessage(message("/grupo status 12"), 1);
  assert(sent.length - beforeLimit < 20, "Private command rate limit must stop excess replies");
  for (const legacy of ['beta', 'stable']) {
    connection.provider = legacy; connection.channel = 'whatsapp';
    await bot.saveBot(1, 1, settings);
  }
  connection.provider = 'wacalls'; connection.channel = 'whatsapp_wacalls';
  events.clear();
  await bot.saveBot(1, 1, { ...settings, options: { ai_enabled: true, ai_in_groups: true } });
  aiPlan = { command: 'status', args: '12', text: '' };
  await bot.handleBotMessage(groupMessage('/ia consulte o grupo'), 1);
  assert.equal(aiCalls, 0, 'Non-admin group participant must never invoke paid AI');
  const authorizedAi = () => message('/ia consulte o grupo', { contactId: 2, ticket: { whatsappId: 8, contactId: 4, isGroup: true } });
  const once = authorizedAi();
  await bot.handleBotMessage(once, 1); await bot.handleBotMessage(once, 1);
  assert.equal(aiCalls, 1, 'AI event replay is ignored');
  for (let index = 0; index < 25; index++) await bot.handleBotMessage(authorizedAi(), 1);
  assert(aiCalls <= 20, 'In-group AI must share the administrative rate cap');
  assert.equal(bot.parseCommand('/only-admin 1').command, 'fechar');
  assert.equal(bot.parseCommand('/rename 12 Novo nome').command, 'nome');
  events.clear();
  await bot.saveBot(1, 1, { ...settings, allow_changes: true, options: { ai_enabled: true, ai_in_groups: true } });
  aiPlan = { command: 'agendar', args: '12 2026-12-31T18:00:00-03:00 | Mensagem de teste', text: '' };
  await bot.handleBotMessage(authorizedAi(), 1);
  assert(!toolCalls.some(call => call.command === 'agendar'), 'AI scheduling proposal does not immediately create a campaign');
  const proposal = [...events.values()].find(item => item.payload?.action === 'schedule');
  assert(proposal?.token);
  await bot.handleBotMessage(message(`/grupo confirmar ${proposal.token}`, { contactId: 2, ticket: { whatsappId: 8, contactId: 4, isGroup: true } }), 1);
  assert.equal(toolCalls.filter(call => call.command === 'agendar').length, 1, 'Explicit admin confirmation creates the scheduled campaign');
  const preserved = JSON.stringify({ ...config, enabled: false });
  await assert.rejects(() => bot.disableBot(2, 8), error => error.statusCode === 404);
  await assert.rejects(() => bot.disableBot(1, 9), error => error.statusCode === 404);
  await assert.rejects(() => bot.disableBot(1, 0), error => error.statusCode === 400);
  const disabled = await bot.disableBot(1, 8);
  assert.equal(disabled.enabled, false);
  assert.equal(JSON.stringify(config), preserved, 'Disable preserves all bot settings');
  const countBeforeDisable = sent.length;
  await bot.handleBotMessage(authorizedAi(), 1);
  assert.equal(sent.length, countBeforeDisable, 'Disabled bot never responds');
  await bot.disableBot(1, 8); // Idempotent.
  console.log(
    "Group control: PASS — template edit/media/tenant whitelist; history validation/admin/company; private bot allowlist/channel/tenant, public menu, CRM once, moderation confirmation/replay/protected numbers."
  );
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
