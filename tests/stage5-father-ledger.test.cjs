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
const row = (id, date, kind, change) => ({ id, date, kind, change, description: kind, category: null });
test('March Ami adjustment reconciles to the Excel closing balance', () => {
  const data = [row(1, '2026-02-28', 'opening_balance', '12330.00'),
    row(2, '2026-03-31', 'ami_settlement', '50.00')];
  const result = ledger.buildFatherLedger('2026-03', data);
  assert.equal(result.opening, '12330.00');
  assert.equal(result.adjustments, '50.00');
  assert.equal(result.closing, '12380.00');
  assert.equal(result.rows[0].balance, '12380.00');
});
test('expenses, receipts and negative adjustments reconcile across months', () => {
  const result = ledger.buildFatherLedger('2026-04', [
    row(1, '2026-03-31', 'opening_balance', '1000.00'),
    row(2, '2026-04-01', 'father_expense', '200.10'),
    row(3, '2026-04-02', 'father_received', '-300.20'),
    row(4, '2026-04-30', 'ami_settlement', '-50.00'),
    row(5, '2026-05-01', 'father_expense', '999.00')]);
  assert.equal(result.opening, '1000.00');
  assert.equal(result.expenses, '200.10');
  assert.equal(result.received, '300.20');
  assert.equal(result.adjustments, '-50.00');
  assert.equal(result.closing, '849.90');
  assert.equal(result.rows.length, 3);
  assert.deepEqual(result.rows.map(r => r.balance), ['1200.10', '899.90', '849.90']);
});
test('opening setup during the month and unknown changes remain visible', () => {
  const result = ledger.buildFatherLedger('2026-04', [
    row(1, '2026-04-01', 'opening_balance', '-100.00'),
    row(2, '2026-04-02', 'other', '10.00')]);
  assert.equal(result.opening, '0.00');
  assert.equal(result.initial, '-100.00');
  assert.equal(result.other, '10.00');
  assert.equal(result.closing, '-90.00');
});
test('empty months carry forward and invalid months are rejected', () => {
  assert.equal(ledger.buildFatherLedger('2027-01', [row(1, '2026-12-31', 'opening_balance', '-5.00')]).closing, '-5.00');
  assert.equal(ledger.isLedgerMonth('2026-13'), false);
  assert.throws(() => ledger.buildFatherLedger('2026-00', []));
});
