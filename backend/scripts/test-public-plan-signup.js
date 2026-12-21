/* Focused catalog/signup contracts, isolated from database and providers. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("../node_modules/typescript");
const records = [{ id: 1, isPublic: false, name: "Privado" }, { id: 2, isPublic: true, name: "Empresa", amount: "120.00", recurrence: "ANUAL" }, { id: 7, isPublic: true, name: "Profissional", amount: "249.00", recurrence: "ANUAL" }];
const queries = [];
const Plan = { findOne: async query => { queries.push(query); return records.find(record => record.isPublic && (query.where.id === undefined || record.id === query.where.id)) || null; } };
class AppError extends Error {}
Plan.findByPk = async id => records.find(record => record.id === id);
const filename = path.resolve(__dirname, "../src/services/PublicSiteServices/PublicPlanService.ts");
const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const moduleMock = { exports: {} };
vm.runInNewContext(compiled, { exports: moduleMock.exports, module: moduleMock, process: { env: {} }, Map, Number, String, require(name) { if (name.endsWith("models/Plan")) return Plan; if (name.endsWith("errors/AppError")) return AppError; if (name.endsWith("ListPublicPlansSimpleService")) return async () => records.filter(record => record.isPublic).map(({isPublic, ...record}) => record); throw Error(name); } });
const S = moduleMock.exports;
(async () => {
  assert.equal((await S.resolveSignupPlan("2")).id, 2);
  assert.equal((await S.resolveSignupPlan(undefined)).id, 2, "legacy absent choice finds public fallback");
  for (const invalid of [1, 999, -2, 1.5, true, {}, [], "2x"]) await assert.rejects(() => S.resolveSignupPlan(invalid));
  assert(queries.every(query => query.where.isPublic === true));
  const page = { content: { sections: [{type:"text", title:"Preservado"}, {type:"plan",planId:1,plan:{name:"Privado",amount:"1"}}, {type:"plan",planId:2,title:"Obsoleto",price:"1",plan:{amount:"1"}}, {type:"plan",planId:999}] } };
  const result = await S.hydratePublicPlanSections(page);
  assert.equal(result.content.sections.length, 2);
  assert.equal(result.content.sections[1].title, "Empresa");
  assert.equal(result.content.sections[1].plan.amount, "120.00");
  assert.equal(result.content.sections[1].price, "120.00");
  assert.equal(result.content.sections[1].plan.recurrence, "ANUAL");
  const controller = fs.readFileSync(path.resolve(__dirname, "../src/controllers/UserController.ts"), "utf8");
  assert(controller.includes('req.url === "/signup" ? await resolveSignupPlan(planId) : null'));
  assert(controller.includes('status: isPublicSignup ? true'));
  assert(controller.includes('signupPlan.recurrence || "MENSAL"'));
  const compiledController = ts.transpileModule(controller, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  let createdCompany = null, companyCreations = 0, createdUser = null, emitted = 0;
  const trialDueDate = "2026-11-05";
  const mocks = {
    "../libs/socket": { getIO: () => ({ of: () => ({ emit: () => { emitted++; } }) }) },
    "../helpers/CheckSettings": async () => "enabled",
    "../errors/AppError": AppError,
    "../services/UserServices/CreateUserService": async data => { createdUser = data; return { id: 42, ...data }; },
    "../services/CompanyService/CreateCompanyService": async data => { companyCreations++; createdCompany = data; return { id: 55, ...data }; },
    "../helpers/TrialSettings": { getTrialDays: async () => 14, getTrialDueDate: () => trialDueDate },
    "../services/SignupService/SendSignupConfirmationEmail": { sendSignupConfirmationEmail: async () => ({ sent: false, error: "isolated QA" }) },
    "../utils/logger": { info() {}, error() {} },
    "../utils/useDate": { useDate: () => ({ dateToClient: value => value }) },
    "../models/Setting": { findOne: async () => null, findAll: async () => [] },
    "../models/Plan": Plan,
    "../services/PublicSiteServices/PublicPlanService": S,
    "../models/Whatsapp": { findOne: async () => null },
    "../libs/wbot": { getWbot: () => { throw Error("No outbound WhatsApp permitted in QA"); } },
    "../services/AuthServices/VerifyRecaptchaService": async () => {},
    "../helpers/passwordPolicy": { __esModule: true, default: /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{10,}$/, passwordPolicyMessage: "Senha forte obrigatória" }
  };
  const controllerModule = { exports: {} };
  vm.runInNewContext(compiledController, {
    exports: controllerModule.exports, module: controllerModule, process: {env:{}}, console, Number, String, Date,
    require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name === "yup") return require("../node_modules/yup");
      if (name === "lodash") return require("../node_modules/lodash");
      if (name.startsWith(".")) return async () => {};
      throw Error(`Unexpected controller dependency: ${name}`);
    }
  });
  const response = { code: null, body: null, status(code) {this.code=code;return this;}, json(body) {this.body=body;return this;} };
  const signupBody = { companyName:"Empresa QA", name:"Responsável", email:"QA@example.com", password:"StrongPassword123!", phone:"5577999999999", planId:7, status:false, dueDate:"2099-12-31", recurrence:"MENSAL" };
  await controllerModule.exports.store({url:"/signup",body:signupBody,ip:"127.0.0.1"}, response);
  assert.equal(companyCreations,1);
  assert.equal(createdCompany.planId,7);
  assert.equal(createdCompany.status,true,"public signup starts active regardless of forged status");
  assert.equal(createdCompany.recurrence,"ANUAL","server plan owns cadence");
  assert.equal(createdCompany.dueDate,trialDueDate,"server owns trial expiration");
  assert.equal(createdCompany.email,"qa@example.com");
  assert.equal(response.code,200);
  assert.equal(response.body.plan,"Profissional");
  assert.equal(response.body.trialDays,14);
  for (const invalid of [1,999,-1,{},[7],true,"7x"]) {
    await assert.rejects(() => controllerModule.exports.store({url:"/signup",body:{...signupBody,planId:invalid},ip:"127.0.0.1"},response));
    assert.equal(companyCreations,1,"invalid plan must fail before creating company");
  }
  await controllerModule.exports.store({url:"/users",user:{companyId:22,profile:"admin"},body:{...signupBody,planId:1,companyId:999}},response);
  assert.equal(companyCreations,1,"authenticated user creation cannot create a tenant");
  assert.equal(createdUser.companyId,22,"authenticated company context overrides spoofed body");
  assert.equal(emitted,1);
  console.log("PASS public signup/catalog: current public plan only, invalid/private rejection, legacy fallback, live prices and cadence");
  console.log("PASS actual UserController.store: selected plan, server cadence/status/trial, invalid plans before persistence, authenticated tenant context");
})().catch(error => { console.error(error); process.exitCode = 1; });
