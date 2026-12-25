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
const ledger = load('father-ledger', { './budget-accounts': accounts, './budget-rules': rules });
const family = load('family-dashboard', { './father-ledger': ledger, './budget-rules': rules });
const owners = [{ id: 1, name: 'Talha', status: 'approved' }, { id: 2, name: 'Brother', status: 'approved' },
  { id: 3, name: 'Pending', status: 'requested' }];
const entry = (id, ownerId, date, kind, change, category = null) => ({ id, ownerId, date, kind, change, category, description: kind });
test('combined ledger preserves separate balances and chronological totals', () => {
  const data = family.buildFamilyDashboard('2026-03', owners, [
    entry(1, 1, '2026-02-28', 'opening_balance', '12330.00'),
    entry(2, 2, '2026-02-28', 'opening_balance', '5000.00'),
    entry(3, 1, '2026-03-01', 'father_expense', '1000.00', 'Food'),
    entry(4, 2, '2026-03-02', 'father_received', '-500.00'),
    entry(5, 1, '2026-03-31', 'ami_settlement', '50.00')
  ]);
  assert.equal(data.summary.opening, '17330.00');
  assert.equal(data.summary.closing, '17880.00');
  assert.equal(data.summary.expenses, '1000.00');
  assert.equal(data.summary.received, '500.00');
  assert.equal(data.summary.adjustments, '50.00');
  assert.deepEqual(data.owners.map(o => o.closing), ['13380.00', '4500.00']);
  assert.deepEqual(data.rows.map(r => r.combinedBalance), ['18330.00', '17830.00', '17880.00']);
  assert.deepEqual(data.categories, [{ name: 'Food', amount: '1000.00' }]);
});
test('unapproved owners and private transaction kinds never enter the report', () => {
  const data = family.buildFamilyDashboard('2026-03', owners, [
    entry(1, 3, '2026-03-01', 'father_expense', '999.00'),
    entry(2, 1, '2026-03-02', 'personal_expense', '-100.00'),
    entry(3, 1, '2026-03-03', 'nani_expense', '-50.00'),
    entry(4, 1, '2026-03-04', 'father_expense', '20.00', 'Food')
  ]);
  assert.equal(data.summary.closing, '20.00');
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].ownerId, 1);
});
test('same-day ordering and signed adjustments reconcile', () => {
  const data = family.buildFamilyDashboard('2026-04', owners, [
    entry(1, 1, '2026-03-31', 'opening_balance', '-100.00'),
    entry(2, 2, '2026-04-01', 'opening_balance', '200.00'),
    entry(3, 1, '2026-04-01', 'ami_settlement', '-50.00')
  ]);
  assert.equal(data.summary.initial, '200.00');
  assert.equal(data.summary.closing, '50.00');
  assert.equal(data.rows[1].combinedBalance, '50.00');
});
