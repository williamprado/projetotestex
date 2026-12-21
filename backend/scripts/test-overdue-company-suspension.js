const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ts = require('../node_modules/typescript'), moment = require('../node_modules/moment');
function load(file, deps) {
  const m = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText, { module: m, exports: m.exports, console, Date, Number,
    require: id => { if (id in deps) return deps[id]; throw Error(`Unexpected dependency ${id}`); } });
  return m.exports;
}
const policy = load('services/SaasBillingService/CompanyBillingState.ts', { moment, '../../errors/AppError': Error });
let company, rows, audit, committed, failAudit = false, invoiceReads = 0;
const events = [], lockOrder = [], tx = { LOCK: { UPDATE: 'UPDATE' } };
const Op = { lte: Symbol('lte'), gt: Symbol('gt') };
const { isSuspensionDebt, suspendOverdueCompany } = load('services/SaasBillingService/SuspendOverdueCompanyService.ts', {
  moment, sequelize: { Op }, '../../database': { transaction: async callback => {
    committed = false;
    const previousStatus = company.status, previousAudit = audit.value;
    try { const result = await callback(tx); committed = true; return result; }
    catch (error) { company.status = previousStatus; audit.value = previousAudit; throw error; }
  } },
  '../../models/Company': { findByPk: async (id, options) => {
    assert.equal(id, 156); assert.strictEqual(options.transaction, tx); assert.equal(options.lock, 'UPDATE');
    lockOrder.push('company'); return company;
  } },
  '../../models/Invoices': { findAll: async options => {
    invoiceReads++; lockOrder.push('invoices');
    assert.equal(options.where.companyId, 156); assert.equal(options.where.status, 'open');
    assert.equal(options.where.dueDate[Op.lte], moment().subtract(3, 'days').format('YYYY-MM-DD'));
    assert.equal(options.where.value[Op.gt], 0);
    assert.strictEqual(options.transaction, tx); assert.equal(options.lock, 'UPDATE'); return rows;
  } },
  '../../models/Setting': { findOrCreate: async options => {
    assert.equal(options.where.companyId, 156); assert.equal(options.where.key, 'saasBillingAccessAudit');
    assert.strictEqual(options.transaction, tx); return [audit];
  } },
  './CompanyBillingState': policy,
  './SubscriptionStateEvents': { notifySubscriptionChanged: (id, reason) => {
    assert(committed, 'cannot emit before commit'); events.push({ id, reason });
  } }
});
const baseCompany = { id: 156, status: true, dueDate: '2026-09-28', expiration_date: '2026-09-28', billing_cycle: 'monthly', recurrence: 'MENSAL' };
const invoice = { id: 125, companyId: 156, status: 'open', dueDate: '2026-05-18', value: 197 };
assert(isSuspensionDebt(baseCompany, invoice, '2026-10-29'));
for (const patch of [
  { status: 'cancelled' }, { status: 'paid' }, { dueDate: '2026-11-25' }, { dueDate: '2026-12-25' },
  { dueDate: '2027-01-25' }, { dueDate: '2026-10-29' }, { dueDate: '2026-10-28' }, { dueDate: '2026-10-27' },
  { dueDate: 'invalid' }, { dueDate: '2026-02-30' }, { companyId: 158 }, { value: 0 }, { value: -1 },
  { value: 'NaN' }, { paymentMeta: { adminCancellationClaim: { state: 'uncertain' } } }
]) assert(!isSuspensionDebt(baseCompany, { ...invoice, ...patch }, '2026-10-29'), JSON.stringify(patch));
assert(isSuspensionDebt(baseCompany, { ...invoice, dueDate: '2026-10-26' }, '2026-10-29'), 'three full days grace');
for (const patch of [
  { status: false }, { id: 1 }, { dueDate: '2026-11-25' }, { expiration_date: '2026-11-25' },
  { billing_cycle: 'unlimited' }, { recurrence: 'ILIMITADO' }, { recurrence: 'UNLIMITED' }
]) assert(!isSuspensionDebt({ ...baseCompany, ...patch }, invoice, '2026-10-29'), JSON.stringify(patch));
const reset = () => {
  lockOrder.length = 0;
  company = { ...baseCompany, dueDate: moment().subtract(40, 'days').format('YYYY-MM-DD'), expiration_date: null,
    update: async function(values, options) { assert.strictEqual(options.transaction, tx); Object.assign(this, values); } };
  audit = { value: '[]', update: async function(values, options) {
    assert.strictEqual(options.transaction, tx); if (failAudit) throw Error('audit failure'); Object.assign(this, values);
  } };
  rows = [ { ...invoice, status: 'cancelled' }, ...[30, 60, 90].map((days, i) => ({ ...invoice, id: 134 + i, dueDate: moment().add(days, 'days').format('YYYY-MM-DD') })) ];
};
(async () => {
  reset(); assert.equal(await suspendOverdueCompany(156), null); assert.equal(company.status, true);
  assert.equal(events.length, 0, 'future and cancelled invoices cannot suspend');
  company.dueDate = moment().add(30, 'days').format('YYYY-MM-DD'); rows = [invoice];
  const readsBefore = invoiceReads;
  assert.equal(await suspendOverdueCompany(156), null); assert.equal(invoiceReads, readsBefore, 'new administrative grant checked before invoice lookup');
  reset(); company.status = false; assert.equal(await suspendOverdueCompany(156), null); assert.equal(company.status, false, 'do not reactivate manual/unknown legacy disable');
  reset(); rows = [invoice];
  const result = await suspendOverdueCompany(156); assert.equal(result.invoiceId, 125); assert.equal(company.status, false);
  assert.deepEqual(lockOrder, ['company', 'invoices']); assert.equal(events.length, 1);
  assert.equal(JSON.parse(audit.value)[0].reason, 'automatic_overdue_invoice'); assert.equal(JSON.parse(audit.value)[0].invoiceId, 125);
  reset(); rows = [invoice]; failAudit = true;
  await assert.rejects(suspendOverdueCompany(156), /audit failure/); assert.equal(company.status, true); assert.equal(events.length, 1, 'failed transaction must not publish');
  const queueSource = fs.readFileSync(path.join(__dirname, '../src/queues.ts'), 'utf8');
  assert(queueSource.includes('await suspendOverdueCompany(Number(c.id))'));
  assert(!queueSource.includes('Company.update({ status: false }'), 'cron cannot bypass debt check');
  console.log('PASS billing suspension: real overdue positive debt only, three-day grace, future/cancelled/paid/zero/foreign/uncertain exclusion, current grants, company->invoice locks, audit and after-commit invalidation (mocked DB).');
})().catch(error => { console.error(error); process.exitCode = 1; });
