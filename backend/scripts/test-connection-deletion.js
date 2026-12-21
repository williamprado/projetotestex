// Regression coverage for deletion handlers, without a database or remote calls.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../src/controllers/WhatsAppController.ts"), "utf8");
const compiled = ts.transpileModule(source, { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } });
assert.equal(compiled.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
let rows, events, nativeDeletes;
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const mocks = {
  "../libs/socket": { getIO: () => ({ of: () => ({ emit: (_, payload) => events.push(payload) }) }) },
  "../errors/AppError": AppError,
  "../models/Whatsapp": { destroy: async ({ where }) => { rows = rows.filter(r => !Object.entries(where).every(([k, v]) => r[k] === v)); } },
  "../services/WhatsappService/ShowWhatsAppService": async (id, companyId) => { const row = rows.find(r => r.id === Number(id) && r.companyId === companyId); if (!row) throw new AppError("not found", 404); return row; },
  "../services/BaileysServices/DeleteBaileysService": async () => { nativeDeletes++; },
  "../services/WhatsappService/DeleteWhatsAppService": async id => { nativeDeletes++; rows = rows.filter(r => r.id !== Number(id)); },
  "../libs/cache": { delFromPattern: async () => {} },
  "../libs/wbot": { removeWbot() {} }
};
const mod = { exports: {} };
vm.runInNewContext(compiled.outputText, { module: mod, exports: mod.exports, console: { log() {} }, require: id => mocks[id] || {} });
const res = { status() { return this; }, json() { return this; } };
const req = id => ({ params: { whatsappId: String(id) }, user: { companyId: 154, profile: "admin" } });
function reset(token) {
  events = []; nativeDeletes = 0;
  rows = [
    { id: 1, companyId: 154, channel: "instagram", facebookUserToken: token },
    { id: 2, companyId: 154, channel: "facebook", facebookUserToken: token },
    { id: 3, companyId: 154, channel: "whatsapp", facebookUserToken: null },
    { id: 4, companyId: 154, channel: "http", facebookUserToken: null },
    { id: 5, companyId: 157, channel: "instagram", facebookUserToken: token }
  ];
}
(async () => {
  for (const handler of [mod.exports.remove, mod.exports.removeAdmin]) {
    for (const token of [null, "", "shared-token"]) {
      reset(token); await handler(req(1), res);
      assert.deepEqual(rows.map(r => r.id), [2, 3, 4, 5]);
      assert.deepEqual(events.map(e => e.whatsappId), [1]);
      assert.equal(nativeDeletes, 0);
    }
    for (const channel of ["instagram", "facebook", "whatsapp", "tiktok"]) {
      for (const hubField of [{ provider: "zernio" }, { zernioAccountId: "hub-account" }]) {
        reset(null); Object.assign(rows[0], { channel }, hubField);
        await assert.rejects(() => handler(req(1), res), e => e.statusCode === 409);
        assert.equal(rows.length, 5); assert.equal(events.length, 0); assert.equal(nativeDeletes, 0);
      }
    }
    reset(null); await assert.rejects(() => handler(req(5), res), e => e.statusCode === 404);
    assert.equal(rows.length, 5);
    reset(null); await handler(req(3), res);
    assert.deepEqual(rows.map(r => r.id), [1, 2, 4, 5]); assert.equal(nativeDeletes, 2);
  }
  reset(null); rows[0].notificameHub = true; await mod.exports.remove(req(1), res);
  assert.deepEqual(rows.map(r => r.id), [2, 3, 4, 5]); assert.equal(events.length, 1);
  console.log("PASS: connection deletion preserves other channels, tenants and Hub history");
})().catch(error => { console.error(error); process.exitCode = 1; });
