const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ts = require('../node_modules/typescript'), moment = require('../node_modules/moment');
const AppError = class extends Error {};
function load(file, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText, { module, exports: module.exports, Date, console, require: name => {
    if (name in dependencies) return dependencies[name]; throw new Error(`Unexpected dependency ${name}`);
  } });
  return module.exports;
}
const state = load('services/SaasBillingService/CompanyBillingState.ts', { moment, '../../errors/AppError': AppError });
const settingUpdates = ['services/SettingServices/UpdateSettingService.ts', 'services/SettingServices/UpdateOneSettingService.ts'].map(file => load(file, {
  '../../errors/AppError': AppError, '../../models/Setting': { findOrCreate: () => { throw new Error('Reserved audit writes must fail before DB'); } }
}).default);
const original = { dueDate: '2026-09-28', expiration_date: '2026-09-28', billing_cycle: 'monthly', recurrence: 'MENSAL' };
assert.equal(state.companyAccessDate({ ...original, expiration_date: new Date('2026-11-28T00:00:00.000Z') }), '2026-11-28');
let patch = state.normalizeCompanyBillingUpdate(original, { dueDate: original.dueDate, expiration_date: '2026-11-28' });
assert.equal(patch.dueDate, '2026-11-28'); assert.equal(patch.expiration_date, '2026-11-28');
patch = state.normalizeCompanyBillingUpdate({ ...original, expiration_date: '2026-11-28' }, {});
assert.equal(patch.dueDate, '2026-11-28', 'legacy grant survives an ordinary edit');
patch = state.normalizeCompanyBillingUpdate(original, { dueDate: '2026-10-03', expiration_date: original.expiration_date });
assert.equal(patch.expiration_date, '2026-10-03', 'the date actually edited wins over stale echoed aliases');
assert.throws(() => state.normalizeCompanyBillingUpdate(original, { dueDate: '2026-10-03', expiration_date: '2026-11-03' }));
assert.throws(() => state.normalizeCompanyBillingUpdate(original, { expiration_date: '2026-02-31' }));
assert.throws(() => state.normalizeCompanyBillingUpdate(original, { expiration_date: '' }));
assert.equal(state.normalizeCompanyBillingUpdate(original, { billing_cycle: 'annual' }).recurrence, 'ANUAL');
assert.equal(state.normalizeCompanyBillingUpdate(original, { recurrence: 'TRIMESTRAL' }).billing_cycle, 'quarterly');
assert.throws(() => state.normalizeCompanyBillingUpdate(original, { recurrence: 'ANUAL', billing_cycle: 'quarterly' }));
assert.equal(state.normalizeCompanyBillingUpdate({ ...original, recurrence: 'ANUAL' }, { ...original, recurrence: 'ANUAL' }).recurrence, undefined, 'echoed legacy monthly default cannot overwrite ANUAL cadence');

let company, invoice, queue = Promise.resolve(), failCompany = false, events = [], sessions = 0, whatsappRows = [], sessionAttempts = [], capturedErrors = 0;
const checkTx = options => assert(options?.transaction, 'mutation/query must be transactional');
const database = { transaction(callback) {
  const task = queue.then(async () => {
    const oldCompany = { ...company }, oldInvoice = { ...invoice };
    try { return await callback({ LOCK: { UPDATE: 'UPDATE' } }); }
    catch (error) { Object.assign(company, oldCompany); Object.assign(invoice, oldInvoice); throw error; }
  }); queue = task.catch(() => {}); return task;
} };
const confirm = load('services/PaymentGatewayService/confirmSaasInvoicePaid.ts', {
  '@sentry/node': { captureException() { capturedErrors++; } }, moment, '../../database': database,
  '../../errors/AppError': AppError,
  '../../models/Company': { findByPk: async (id, options) => { checkTx(options); assert.equal(options.lock, 'UPDATE'); assert.equal(id, company.id); return company; } },
  '../../models/Invoices': {
    findByPk: async id => id === invoice.id ? { id, companyId: invoice.companyId } : null,
    findOne: async options => { checkTx(options); assert.equal(options.lock, 'UPDATE'); return options.where.id === invoice.id && options.where.companyId === invoice.companyId ? invoice : null; }
  },
  '../../models/Plan': { findByPk: async (_id, options) => { checkTx(options); return { recurrence: 'MENSAL' }; } },
  '../../libs/socket': { getIO: () => ({ of: tenant => ({ emit: (name, payload) => events.push({ tenant, name, payload }) }) }) },
  '../WhatsappService/ListWhatsAppsService': async () => whatsappRows,
  '../WbotServices/StartWhatsAppSession': { StartWhatsAppSession: whatsapp => { sessionAttempts.push(whatsapp.id); if (whatsapp.id === 1) throw new Error('fixture unavailable channel'); sessions++; } },
  '../../utils/logger': { info() {} },
  '../SaasBillingService/SubscriptionStateEvents': { notifySubscriptionChanged() {} },
  '../SaasBillingService/CompanyBillingState': state,
  '../SaasBillingService/EnsureInvoiceLadderService': {
    recurrencePeriodMonths: value => value === 'ILIMITADO' ? null : value === 'ANUAL' ? 12 : 1,
    ensureInvoiceLadder: async () => {}
  }
}).confirmSaasInvoicePaid;
function reset(access = '2099-05-20', due = '2099-02-20') {
  events = []; failCompany = false; whatsappRows = [];
  company = { id: 7, planId: 2, status: false, dueDate: access, expiration_date: access, recurrence: 'MENSAL',
    async update(values, options) { checkTx(options); if (failCompany) throw new Error('fixture write failure'); Object.assign(this, values); return this; }
  };
  invoice = { id: 31, companyId: 7, status: 'open', dueDate: due, paymentMeta: { issued: 'kept' },
    async update(values, options) { checkTx(options); Object.assign(this, values); return this; }
  };
}
(async () => {
  for (const update of settingUpdates) await assert.rejects(() => update({ key: 'saasBillingAccessAudit', value: '[]', companyId: 7 }), /Registro de auditoria/);
  reset();
  const info = { provider: 'manual', actorUserId: 4, reason: 'Conferência bancária', requestKey: 'fixture' };
  assert.deepEqual(await Promise.all([confirm(31, info), confirm(31, info)]), [true, false]);
  assert.equal(invoice.status, 'paid'); assert.equal(company.dueDate, '2099-05-20', 'paying historical debt does not grant an extra cycle');
  assert.equal(company.expiration_date, company.dueDate); assert.equal(company.status, true);
  assert.equal(invoice.paymentMeta.payment.actorUserId, 4); assert.equal(invoice.paymentMeta.issued, 'kept');
  assert.equal(events.length, 1); assert.equal(events[0].tenant, '7');
  reset('2099-05-20', '2099-06-20'); await confirm(31, info);
  assert.equal(company.dueDate, '2099-07-20', 'advance payment grants its actual cycle');
  reset('2000-01-20', '2000-01-20'); await confirm(31, info);
  assert.equal(company.status, false, 'insufficient old payment cannot reactivate an expired contract');
  reset(); invoice.status = 'cancelled'; assert.equal(await confirm(31, info), false); assert.equal(events.length, 0);
  reset(); invoice.paymentMeta.issuing = { token: 'fixture' }; await assert.rejects(() => confirm(31, info)); assert.equal(invoice.status, 'open');
  reset(); invoice.paymentMeta.adminCancellationClaim = { token: 'fixture', state: 'pending' }; await assert.rejects(() => confirm(31, info));
  assert.equal(await confirm(31, { provider: 'asaas' }), true, 'verified gateway payment wins over an in-flight cancellation');
  reset(); invoice.paymentMeta.adminCancellationClaim = { token: 'fixture', state: 'blocked', providerStatus: 'RECEIVED' }; await confirm(31, info); assert.equal(invoice.status, 'paid', 'operator can reconcile a blocked cancellation with verified manual receipt');
  reset(); invoice.status = 'cancelled'; assert.equal(await confirm(31, { provider: 'asaas' }), true, 'late verified real payment remains reconcilable after a local cancellation');
  reset(); failCompany = true; await assert.rejects(() => confirm(31, info));
  assert.equal(invoice.status, 'open', 'invoice/company transition rolls back as a unit'); assert.equal(events.length, 0);
  reset(); company.recurrence = 'ILIMITADO'; await confirm(31, info); assert.equal(company.dueDate, '2099-05-20');
  assert.equal(company.status, true); assert.equal(sessions, 0);
  reset(); whatsappRows = [{ id: 1, channel: 'whatsapp', status: 'DISCONNECTED' }, { id: 2, channel: 'whatsapp', status: 'DISCONNECTED' }];
  await confirm(31, info); assert.deepEqual(sessionAttempts, [1, 2]); assert.equal(sessions, 1); assert.equal(capturedErrors, 1, 'a channel restart failure is isolated and reported');
  const cron = fs.readFileSync(path.join(__dirname, '../src/queues.ts'), 'utf8');
  assert(cron.includes('const dueDate = companyAccessDate(c)'));
  assert(cron.includes('await suspendOverdueCompany(Number(c.id))'), 'cron delegates to the transactional current-company/debt check');
  assert(cron.includes('companyAccessDate(currentCompany) !== suspended.accessDate'), 'each provider disconnect rechecks a grant made while a previous channel was logging out');
  const loopStart = cron.indexOf('for (const whatsapp of whatsapps)', cron.indexOf('if (!suspended) continue;'));
  const loopEnd = cron.indexOf('          } catch (error)', loopStart);
  const disconnectLoop = cron.slice(loopStart, loopEnd);
  let liveCompany = { id: 7, status: false, dueDate: '2000-01-20', expiration_date: '2000-01-20', billing_cycle: 'monthly', recurrence: 'MENSAL' };
  const snapshot = { ...liveCompany }, disconnected = [];
  await vm.runInNewContext(`(async () => { ${disconnectLoop} })()`, {
    c: snapshot, suspended: { accessDate: '2000-01-20', billing_cycle: 'monthly', recurrence: 'MENSAL' }, companyAccessDate: state.companyAccessDate,
    Company: { findByPk: async () => liveCompany }, logger: { info() {} },
    whatsapps: [1, 2].map(id => ({ id, session: 'fixture', update: async () => disconnected.push(id) })),
    getWbot: () => ({ logout: async () => { liveCompany = { ...liveCompany, status: true, dueDate: '2099-01-20', expiration_date: '2099-01-20' }; } })
  });
  assert.deepEqual(disconnected, [1], 'a grant made while the first channel logs out prevents disconnecting the next channel');
  console.log('PASS company billing consistency: aliases, legacy grants, date/cycle validation, concurrent payment idempotency, historical debt, rollback, tenant socket and stale cron guard');
})().catch(error => { console.error(error); process.exitCode = 1; });
