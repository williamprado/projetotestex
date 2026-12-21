const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const babel = require('../node_modules/@babel/core'), moment = require('../node_modules/moment');
const source = fs.readFileSync(path.join(__dirname, '../src/utils/companyBillingDate.js'), 'utf8');
const moduleCopy = { exports: {} };
const code = babel.transformSync(source, { babelrc: false, configFile: false, plugins: [require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code;
vm.runInNewContext(code, { module: moduleCopy, exports: moduleCopy.exports, Date, Number, require: id => { assert.equal(id, 'moment'); return moment; } });
const { companyBillingDate, companyBillingDateLabel, companyBillingFormPayload } = moduleCopy.exports;
for (const zone of ['America/Sao_Paulo', 'UTC', 'Asia/Tokyo']) {
  process.env.TZ = zone;
  const record = Object.freeze({ dueDate: '2026-09-28T03:00:00.000Z', expiration_date: '2026-11-28T00:00:00.000Z' });
  assert.equal(companyBillingDate(record), '2026-11-28');
  assert.equal(companyBillingDateLabel(record), '28/11/2026');
  assert.equal(companyBillingDate({ dueDate: '2026-11-25T03:00:00.000Z' }), '2026-11-25');
  assert.equal(companyBillingDate({ expiration_date: '2026-11-28' }), '2026-11-28');
}
assert.equal(companyBillingDate({ expiration_date: '2026-02-30' }), '');
assert.equal(companyBillingDate({ dueDate: 'invalid', expiration_date: '2026-11-28' }), '2026-11-28');
assert.equal(companyBillingDateLabel({}), '-');
assert.equal(companyBillingDateLabel({ recurrence: 'ILIMITADO' }), 'Ilimitado');
assert.equal(companyBillingDateLabel({ billing_cycle: 'unlimited' }), 'Ilimitado');
assert.equal(companyBillingDate(undefined), '');
const edited = Object.freeze({ id: 156, status: false, expiration_date: '2026-10-01' });
assert.equal(companyBillingFormPayload(edited).dueDate, '2026-10-01', 'explicit edit replaces both legacy aliases');
assert.equal(companyBillingFormPayload(edited).status, false, 'date edits do not silently activate');
assert.equal(companyBillingFormPayload({ name: 'New' }).dueDate, undefined, 'preserve creation defaults');
console.log('PASS company deadlines: same civil date in Sao Paulo/UTC/Tokyo, latest granted alias, no input mutation, invalid/missing/unlimited values.');
