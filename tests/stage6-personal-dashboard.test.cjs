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
const d = load('personal-dashboard', { './budget-accounts': accounts, './budget-rules': rules });
const account = (id, kind, opening, closing, includeInTotal = true) => ({ id, name: kind, kind, opening, closing, includeInTotal });
const event = (id, kind, amount, category = null, incomeKind = null, date = '2026-03-15') =>
  ({ id, kind, amount, category, incomeKind, date, description: kind });
test('personal totals include Father and Ami and exclude Nani', () => {
  const result = d.buildPersonalDashboard('2026-03', [
    account(1, 'cash', '5000', '4000'), account(2, 'father', '12330', '12380'),
    account(3, 'ami', '50', '0'), account(4, 'nani', '-500', '-2000', false)
  ], []);
  assert.equal(result.opening, '17380.00');
  assert.equal(result.closing, '16380.00');
  assert.equal(result.father, '12380.00');
  assert.equal(result.ami, '0.00');
  assert.equal(result.nani, '-2000.00');
});
test('income and personal spending exclude transfers and family settlements', () => {
  const result = d.buildPersonalDashboard('2026-03', [], [
    event(1, 'income', '1000.10', null, 'salary'), event(2, 'income', '200.20', null, 'gift'),
    event(3, 'personal_expense', '10.10', 'Food'), event(4, 'personal_expense', '0.20', 'Food'),
    event(5, 'father_expense', '500'), event(6, 'ami_expense', '100'),
    event(7, 'nani_expense', '300'), event(8, 'nani_received', '300'),
    event(9, 'father_received', '500'), event(10, 'ami_received', '100'),
    event(11, 'transfer', '800'), event(12, 'ami_settlement', '-50'),
    event(13, 'personal_expense', '999', 'Other', null, '2026-04-01')
  ]);
  assert.equal(result.income, '1200.30');
  assert.equal(result.spending, '10.30');
  assert.deepEqual(result.categories, [{ name: 'Food', amount: '10.30' }]);
  assert.equal(result.fatherExpenses, '500.00');
  assert.equal(result.amiExpenses, '100.00');
  assert.equal(result.naniExpenses, '300.00');
  assert.equal(result.transfers, '800.00');
  assert.equal(result.incomeSources.length, 2);
});
test('decimal totals remain exact beyond a single entry precision', () => {
  const result = d.buildPersonalDashboard('2026-03', [
    account(1, 'cash', '9999999999999999.99', '9999999999999999.99'),
    account(2, 'bank', '0.02', '0.02')
  ], []);
  assert.equal(result.closing, '10000000000000000.01');
});
test('invalid month and missing amounts fail visibly', () => {
  assert.equal(d.isDashboardMonth('2026-13'), false);
  assert.throws(() => d.buildPersonalDashboard('2026-00', [], []));
  assert.throws(() => d.buildPersonalDashboard('2026-03', [], [event(1, 'income', null)]));
});
