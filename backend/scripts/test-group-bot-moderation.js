/* Real moderation module, isolated persistence/provider boundaries. No network. */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ts = require("../node_modules/typescript");
const counts = new Map(), sent = [], removed = [], logs = [];
const db = { query: async (sql, { replacements: r }) => {
  assert(sql.includes("ON CONFLICT(company_id,whatsapp_id,group_id,participant,rule)"));
  const key = [r.companyId, r.whatsappId, r.groupId, r.participant, r.rule].join(":");
  const total = (counts.get(key) || 0) + 1;
  counts.set(key, total);
  return [{ total }];
} };
const file = path.resolve(__dirname, "../src/services/GroupManagementServices/GroupBotModerationService.ts");
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText, {
  exports: exportsObject,
  require: name => {
    if (name === "sequelize") return { QueryTypes: { SELECT: "SELECT" } };
    if (name === "../../database") return { __esModule: true, default: db };
    if (name === "../../models/GroupCampaignLog") return { __esModule: true, default: { create: async log => logs.push(log) } };
    if (name === "../../helpers/groupProtocolMessage") {
      const target = {};
      vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../src/helpers/groupProtocolMessage.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: target });
      return target;
    }
    throw Error(`Unexpected dependency ${name}`);
  }
}, { filename: file });
const { moderateGroupMessage, detectedRules } = exportsObject;
const visitor = { id: "5511999999999@s.whatsapp.net", isAdmin: false };
const bot = { id: "123456789012345@lid", admin: "admin" };
let members, removalResult, throwRemoval;
const provider = {
  getSelfJids: () => ["123456789012345:4@lid"],
  getGroupMetadata: async () => ({ participants: members }),
  removeMember: async (...args) => { removed.push(args); if (throwRemoval) throw Error("timeout secret should not be logged"); return removalResult; },
  sendGroupMessage: async (...args) => sent.push(args)
};
const context = {
  companyId: 1, wa: { id: 8, number: "5511888888888" },
  group: { id: 12, groupJid: "123@g.us" }, contact: { number: "5511999999999" }, provider,
  config: { allowed_numbers: [], options: { moderation: { enabled: true, rules: ["link", "sticker", "audio"] } } }
};
const reset = () => { counts.clear(); sent.length = 0; removed.length = 0; logs.length = 0; members = [visitor, bot]; removalResult = [{ status: "200" }]; throwRemoval = false; };
const message = (body = "https://example.com", mediaType = "text") => moderateGroupMessage({ ...context, message: { body, mediaType } });
(async () => {
  reset();
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "audio/ogg", body: "áudio" })), ["audio"]);
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "image", body: "Figurinha", dataJson: JSON.stringify({ groupBotType: "sticker" }) })), ["sticker"]);
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "image", body: "Figurinha", dataJson: JSON.stringify({ message: { ephemeralMessage: { message: { stickerMessage: {} } } } }) })), ["sticker"]);
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "application", body: "Documento", dataJson: JSON.stringify({ message: { documentWithCaptionMessage: { message: { documentMessage: {} } } } }) })), ["document"]);
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "application", body: "manual.com.br.pdf", dataJson: JSON.stringify({ message: { documentMessage: { fileName: "manual.com.br.pdf" } } }) })), ["document"], 'Filename is not a posted link');
  assert.deepStrictEqual(Array.from(detectedRules({ mediaType: "image", body: "Imagem", dataJson: JSON.stringify({ groupBotType: 'image', groupBotText: 'https://example.com' }) })), ['link', 'image']);
  await message(); await message("figurinha", "sticker"); await message("áudio", "audio");
  assert.strictEqual(removed.length, 0, "different modalities do not combine");
  assert.strictEqual(counts.size, 3);
  await message(); await message();
  assert.strictEqual(removed.length, 1, "third link requests removal");
  assert.strictEqual(logs.length, 1);
  assert(sent.some(([, content]) => content.text.includes("remoção foi solicitada")));
  await message();
  assert.strictEqual(removed.length, 1, "later messages do not repeat an already claimed removal");

  reset();
  await Promise.all([message(), message(), message(), message()]);
  assert.strictEqual(removed.length, 1, "atomic third-occurrence result grants one removal across workers");

  reset(); members = [{ ...visitor, isAdmin: true }, bot];
  await message(); assert.strictEqual(counts.size, 0, "protect current admins");
  reset(); members = [{ ...visitor, is_admin: "false" }, bot];
  await message(); assert.strictEqual(counts.size, 1, "string false never grants admin privileges");
  reset(); members = [visitor, { ...bot, admin: null, isAdmin: "false" }];
  await message(); assert.strictEqual(counts.size, 0, "non-admin bot must not moderate");
  reset(); members = undefined;
  await message(); assert.strictEqual(counts.size, 0, "missing live metadata fails closed");

  reset(); removalResult = [{ status: "403" }];
  await message(); await message(); await message();
  assert.strictEqual(logs.length, 1);
  assert(logs[0].message.includes("revisão manual"));
  assert(!sent.some(([, content]) => content.text.includes("remoção foi solicitada")), "rejected provider status never announces success");
  reset(); throwRemoval = true;
  await message(); await message(); await message(); await message();
  assert.strictEqual(removed.length, 1, "ambiguous timeout requires manual review rather than retry");
  assert(!JSON.stringify(logs).includes("secret"), "audit excludes raw provider errors");

  reset();
  await message();
  await moderateGroupMessage({ ...context, companyId: 2, message: { body: "https://example.com" } });
  await moderateGroupMessage({ ...context, group: { id: 13, groupJid: "456@g.us" }, message: { body: "https://example.com" } });
  assert.strictEqual(counts.size, 3, "count key isolates company and group");
  console.log("PASS group bot moderation: independent rules, atomic removal, admin/LID protection, provider failures, scoped counters");
})().catch(error => { console.error(error); process.exitCode = 1; });
