const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
function load(name, dependencies = {}) {
  const filename = path.join(__dirname, '../src/lib', name + '.ts');
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = new Module(filename, module);
  mod.filename = filename;
  const original = mod.require.bind(mod);
  mod.require = id => dependencies[id] || original(id);
  mod._compile(js, filename);
  return mod.exports;
}
const accounts = load('budget-accounts');
const rules = load('budget-rules', { './budget-accounts': accounts });
const dashboard = load('personal-dashboard', { './budget-accounts': accounts, './budget-rules': rules });
const report = load('monthly-report', { './personal-dashboard': dashboard, './budget-rules': rules });
const account = (id, kind, opening, setup, activity, closing, includeInTotal = true) =>
  ({ id, name: kind, kind, opening, setup, activity, closing, includeInTotal });
const event = (kind, amount, date = '2026-03-31') => ({ id: 1, kind, amount, date, description: kind, category: null, incomeKind: kind === 'income' ? 'salary' : null });
test('month boundaries handle year changes and leap years', () => {
  assert.equal(report.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(report.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(report.lastDay('2024-02'), '2024-02-29');
  assert.equal(report.lastDay('2026-02'), '2026-02-28');
});
test('account roll-forward includes setup and excludes Nani from totals', () => {
  const r = report.buildMonthlyReport('2026-03', [
    account(1, 'cash', '100', '50', '-20.25', '129.75'),
    account(2, 'father', '12330', '0', '50', '12380'),
    account(3, 'ami', '50', '0', '-50', '0'),
    account(4, 'nani', '-100', '0', '-10', '-110', false)
  ], [event('income', '50'), event('personal_expense', '20.25'), event('ami_settlement', '50'),
    event('nani_expense', '10'), event('father_received', '500', '2026-04-01')]);
  assert.equal(r.opening, '12480.00');
  assert.equal(r.closing, '12509.75');
  assert.equal(r.income, '50.00');
  assert.equal(r.spending, '20.25');
  assert.equal(r.adjustments, '50.00');
  assert.equal(r.naniExpenses, '10.00');
  assert.equal(r.fatherReceived, '0.00');
});
test('unbalanced account roll-forwards fail', () => {
  assert.throws(() => report.buildMonthlyReport('2026-03', [account(1, 'cash', '10', '0', '-1', '10')], []));
});
test('optional actuals must match recorded physical balances exactly', () => {
  const a = [account(1, 'cash', '10', '0', '0', '10.00'), account(2, 'father', '0', '0', '0', '0')];
  assert.doesNotThrow(() => report.reconcileActuals(a, {}));
  assert.doesNotThrow(() => report.reconcileActuals(a, { '1': '10.00' }));
  assert.throws(() => report.reconcileActuals(a, { '1': '9.99' }));
  assert.throws(() => report.reconcileActuals(a, { '2': '0' }));
});
