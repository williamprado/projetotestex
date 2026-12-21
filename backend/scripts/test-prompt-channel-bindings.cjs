const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");

const sourcePath = path.join(__dirname, "../src/services/PromptChannelBindingServices/SavePromptChannelBindingsService.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const updates = [];
const saves = [];
const tx = { LOCK: { UPDATE: "UPDATE" } };
const company = { id: 12 };
const prompt = { id: 77 };
const mockSequelize = { transaction: async callback => callback(tx) };
const dependencies = {
  sequelize: { Op: { in: "OP_IN", notIn: "OP_NOT_IN" } },
  "../../errors/AppError": class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } },
  "../../database": mockSequelize,
  "../../models/Company": { findByPk: async (id, options) => (id === 12 && options.lock === "UPDATE" ? company : null) },
  "../../models/Prompt": { findOne: async options => (options.where.id === 77 && options.where.companyId === 12 ? prompt : null) },
  "../../models/PromptChannelBinding": {
    __esModule: true,
    PROMPT_CHANNEL_BINDING_CHANNEL_TYPES: ["whatsapp", "webchat"],
    default: { update: async (payload, options) => { updates.push({ payload, options }); return [1]; } }
  },
  "./SavePromptChannelBindingService": async input => {
    assert.strictEqual(input.transaction, tx);
    assert.strictEqual(input.preserveOtherBindings, true);
    const saved = { id: saves.length + 100 };
    saves.push({ input, saved });
    return saved;
  }
};
const testModule = { exports: {} };
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true }
}).outputText;
vm.runInNewContext(compiled, {
  module: testModule, exports: testModule.exports,
  require: id => {
    if (id in dependencies) return dependencies[id];
    throw new Error(`Unexpected dependency: ${id}`);
  }
});
const save = testModule.exports.default;

(async () => {
  const result = await save({
    companyId: 12,
    promptId: 77,
    managedChannelTypes: ["whatsapp", "whatsapp", "webchat", "invalid"],
    bindings: [
      { channelType: "whatsapp", whatsappId: 41, isActive: true },
      { channelType: "whatsapp", whatsappId: 42, isActive: true }
    ]
  });
  assert.strictEqual(result.length, 2);
  assert.strictEqual(saves.length, 2);
  assert.deepStrictEqual(saves.map(item => item.input.whatsappId), [41, 42]);
  assert.strictEqual(updates[0].options.where.id.OP_NOT_IN.length, 2);
  assert.strictEqual(Array.from(updates[0].options.where.channelType.OP_IN).join(","), "whatsapp");

  await save({ companyId: 12, promptId: 77, managedChannelTypes: ["whatsapp"], bindings: [] });
  assert.strictEqual(updates[1].options.where.id, undefined);

  let transactionsBeforeInvalid = 0;
  const transactionCount = mockSequelize.transaction;
  mockSequelize.transaction = async callback => { transactionsBeforeInvalid += 1; return transactionCount(callback); };
  await assert.rejects(save({
    companyId: 12, promptId: 77, managedChannelTypes: ["whatsapp"],
    bindings: [{ channelType: "whatsapp", channelId: 999 }]
  }), error => error.statusCode === 400);
  assert.strictEqual(transactionsBeforeInvalid, 0);
  console.log("Prompt multi-channel binding service passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });
