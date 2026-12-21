const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const ts = require("../node_modules/typescript");
const file = path.resolve(__dirname, "../src/services/CompanyService/CompanyUpdatePolicy.ts");
const moduleMock = { exports: {} };
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, {
  exports: moduleMock.exports, module: moduleMock, Date, require: () => AppError
});
const policy = moduleMock.exports.companyUpdatePayload;
const company = { id: 179, status: true, planId: 2, dueDate: "2026-11-29", expiration_date: new Date("2026-11-29T00:00:00Z"), recurrence: "MENSAL", billing_cycle: "monthly" };
const actor = { id: 4, companyId: 179, profile: "admin", super: false };
const forbidden = e => e.statusCode === 403;
assert.throws(() => policy(null, company, {}), forbidden);
assert.throws(() => policy({ ...actor, companyId: 12 }, company, {}), forbidden);
assert.throws(() => policy({ ...actor, profile: "user" }, company, { name: "Teste" }), forbidden);
for (const data of [{ planId: 3 }, { status: false }, { dueDate: "2027-01-01" }, { expiration_date: null }, { billing_cycle: "annual" }, { campaignsEnabled: true }]) assert.throws(() => policy(actor, company, data), forbidden);
const ordinary = policy(actor, company, { name: "Perfil", planId: "2", status: true, expiration_date: "2026-11-29T00:00:00.000Z", id: 12, super: true, password: "" });
assert.deepStrictEqual(JSON.parse(JSON.stringify(ordinary)), { name: "Perfil" });
const privileged = policy({ ...actor, companyId: 1, super: true }, company, { planId: 3, status: true, dueDate: "2027-01-01", id: 12, saasIntroOffer: { amount: 0 }, billingChangedBy: 99 });
assert.deepStrictEqual(JSON.parse(JSON.stringify(privileged)), { status: true, planId: 3, dueDate: "2027-01-01" });
const controller = fs.readFileSync(path.resolve(__dirname, "../src/controllers/CompanyController.ts"), "utf8");
assert(controller.includes("{ ...companyData, id, billingChangedBy: Number(requestUser.id) }"), "path and audit actor remain authoritative");
assert(controller.includes("id: req.user.id, companyId: req.user.companyId"), "privilege checked against tenant-scoped database actor");
console.log("company update policy: permissions, tenant isolation, protected fields, legacy echoes and authoritative ID passed");
