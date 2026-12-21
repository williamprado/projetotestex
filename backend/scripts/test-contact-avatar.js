/* Focused actual avatar projection and refresh service; external boundaries isolated. */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ts = require("../node_modules/typescript");
function load(file, mocks = {}) {
  const filename = path.resolve(__dirname, "../src", file), module = { exports: {} };
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
  vm.runInNewContext(result.outputText, { module, exports: module.exports, URL, process, console,
    require: id => { if (id in mocks) return mocks[id]; throw Error("Unexpected dependency " + id); } }, { filename });
  return module.exports;
}
const helpers = load("helpers/contactPictureUrl.ts");
for (const bad of ["javascript:alert(1)", "data:image/png;base64,AA", "http://images.test/a.png", "https://user:pass@images.test/a.png", "https://images.test/nopicture.png"]) assert.equal(helpers.remoteContactPicture(bad), null);
const settings = { file: "", remote: "https://images.test/avatar.png", companyId: 7, backendUrl: "https://api.test", frontendUrl: "https://app.test" };
assert.equal(helpers.contactPictureUrl(settings), settings.remote);
assert.equal(helpers.contactPictureUrl({ ...settings, file: "local.png" }), "https://api.test/public/company7/contacts/local.png");
assert.equal(helpers.contactPictureUrl({ ...settings, file: "nopicture.png" }), settings.remote);
assert.equal(helpers.contactPictureUrl({ ...settings, remote: "" }), null);
assert(fs.readFileSync(path.resolve(__dirname, "../src/models/Contact.ts"), "utf8").includes("return contactPictureUrl({"));
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const connection = { id: 44, companyId: 7, zernioAccountId: "account-correct", provider: "zernio" };
let photo = "https://images.test/fresh.png", apiCalls = 0, keyCalls = 0, rows = [], missingContact = false;
const contact = { id: 17, whatsappId: 44, companyId: 7, number: "zernio:whatsapp:person", urlPicture: "old-local.png", getDataValue(key) { return this[key]; }, profilePicUrl: "https://images.test/old.png", async update(values) { Object.assign(this, values); }, async reload() {} };
const refresh = load("services/ContactServices/RefreshContactProfilePicService.ts", {
  axios: { get: async (url, options) => { apiCalls++; assert(url.endsWith("/contacts/right%2Fcontact")); assert.equal(options.headers.Authorization, "Bearer correct-test-key"); return { data: { contact: { avatarUrl: photo } } }; } },
  sequelize: { Op: { ne: Symbol("ne") } },
  "../../errors/AppError": AppError,
  "../../models/Contact": { findOne: async ({ where }) => !missingContact && where.companyId === 7 ? contact : null },
  "../../models/Whatsapp": { findOne: async ({ where }) => { assert.deepEqual(where, { id: 44, companyId: 7 }); return connection; } },
  "../../models/Ticket": {},
  "../../models/Message": { findAll: async query => { assert.deepEqual(query.include[0].where, { companyId: 7, whatsappId: 44 }); return rows; } },
  "../ChannelHubService/ZernioService": { getAccountHubSetting: async (company, account) => { keyCalls++; assert.equal(company, 7); assert.equal(account, "account-correct"); return { active: true, apiKey: "correct-test-key" }; } },
  "../../helpers/GetDefaultWhatsApp": () => { throw Error("must not guess default account"); },
  "../../helpers/normalizeContactNumber": {},
  "../../utils/logger": { warn() {}, debug() {} },
  "../../helpers/contactPictureUrl": helpers
}).default;
const row = payload => ({ dataJson: JSON.stringify(payload) });
(async () => {
  rows = [row({ data: { accountId: "other-account", sender: { contactId: "wrong" } } }), row({ payload: { accountId: "account-correct", conversation: { contactId: "right/contact" } } })];
  await refresh({ contactId: 17, companyId: 7 });
  assert.equal(contact.profilePicUrl, photo); assert.equal(contact.urlPicture, "", "successful refresh invalidates stale local photo"); assert.equal(apiCalls, 1); assert.equal(keyCalls, 1);
  photo = "";
  await assert.rejects(() => refresh({ contactId: 17, companyId: 7 }), e => e.statusCode === 404 && e.message.includes("provedor"));
  assert.equal(contact.profilePicUrl, "https://images.test/fresh.png", "missing provider photo preserves old photo");
  rows = [row({ sender: { id: "platform-id-is-not-contact-id" } })];
  await assert.rejects(() => refresh({ contactId: 17, companyId: 7 }), e => e.statusCode === 404);
  assert.equal(apiCalls, 2, "no fabricated contact API lookup");
  missingContact = true;
  await assert.rejects(() => refresh({ contactId: 17, companyId: 8 }), e => e.statusCode === 404);
  console.log("PASS contact avatars: remote projection, local priority, URL safety, exact tenant/account credential, conversation identity, empty-photo preservation");
})().catch(e => { console.error(e); process.exitCode = 1; });
