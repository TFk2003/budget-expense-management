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
const accountsModule = load('budget-accounts');
const r = load('budget-rules', { './budget-accounts': accountsModule });
const accounts = [
  { id: 1, kind: 'cash', openingDate: '2026-01-01' },
  { id: 2, kind: 'bank', openingDate: '2026-01-01' },
  { id: 3, kind: 'father', openingDate: '2026-01-01' },
  { id: 4, kind: 'ami', openingDate: '2026-01-01' },
  { id: 5, kind: 'nani', openingDate: '2026-01-01' }
];
const base = { date: '2026-03-31', description: 'test', amount: '1000', accountId: 1,
  targetAccountId: null, categoryId: null, incomeKind: null, requestKey: '00000000-0000-4000-8000-000000000001' };
const postings = (kind, extra = {}, balance = '0') => r.planPostings({ ...base, kind, ...extra }, accounts, balance)
  .map(p => [p.accountId, r.decimal(p.cents)]);
test('personal expense and income affect only the selected account', () => {
  assert.deepEqual(postings('personal_expense'), [[1, '-1000.00']]);
  assert.deepEqual(postings('income'), [[1, '1000.00']]);
});
test('own transfer preserves total', () => {
  assert.deepEqual(postings('transfer', { targetAccountId: 2 }), [[1, '-1000.00'], [2, '1000.00']]);
});
test('father and mother expenses and receipts use opposite settlement signs', () => {
  assert.deepEqual(postings('father_expense'), [[1, '-1000.00'], [3, '1000.00']]);
  assert.deepEqual(postings('father_received'), [[1, '1000.00'], [3, '-1000.00']]);
  assert.deepEqual(postings('ami_expense'), [[1, '-1000.00'], [4, '1000.00']]);
  assert.deepEqual(postings('ami_received'), [[1, '1000.00'], [4, '-1000.00']]);
});
test('Nani expenses increase and receipts decrease the separate settlement', () => {
  assert.deepEqual(postings('nani_expense'), [[1, '-1000.00'], [5, '1000.00']]);
  assert.deepEqual(postings('nani_received'), [[1, '1000.00'], [5, '-1000.00']]);
});
test('March adjustment and negative Ami balance use signed amounts', () => {
  assert.deepEqual(postings('ami_settlement', {}, '50'), [[4, '-50.00'], [3, '50.00']]);
  assert.deepEqual(postings('ami_settlement', {}, '-2000'), [[4, '2000.00'], [3, '-2000.00']]);
  assert.deepEqual(postings('ami_settlement', {}, '0'), [[4, '0.00'], [3, '0.00']]);
});
test('decimal math is exact and date validation handles month ends', () => {
  assert.equal(r.decimal(r.cents('0.10') + r.cents('0.20')), '0.30');
  assert.equal(r.monthEnd('2024-02-29'), true);
  assert.equal(r.monthEnd('2026-02-28'), true);
  assert.equal(r.monthEnd('2026-03-30'), false);
});
test('invalid inputs and entries before opening are rejected', () => {
  assert.throws(() => r.parseBudgetInput({ ...base, kind: 'personal_expense', amount: '-1' }));
  assert.throws(() => r.parseBudgetInput({ ...base, kind: 'income' }));
  assert.throws(() => r.parseBudgetInput({ ...base, kind: 'transfer', targetAccountId: 1 }));
  assert.throws(() => r.parseBudgetInput({ ...base, kind: 'ami_settlement', date: '2026-03-30', amount: '', accountId: null }));
  assert.throws(() => postings('personal_expense', { date: '2025-12-31' }));
  assert.throws(() => postings('personal_expense', { accountId: 3 }));
});
