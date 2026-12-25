const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');
const path = require('node:path');
const filename = path.join(__dirname, '../src/lib/budget-accounts.ts');
const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = new Module(filename, module);
mod.filename = filename;
mod._compile(js, filename);
const { isMoney, isDate, isAccountKind } = mod.exports;

test('decimal opening amounts preserve signed values and reject invalid precision', () => {
  for (const value of ['0', '-2000', '50.25', '9999999999999999.99']) assert.equal(isMoney(value), true);
  for (const value of ['', '1.001', 'NaN', '1e3', '10000000000000000', 2]) assert.equal(isMoney(value), false);
});
test('dates reject invalid calendar days', () => {
  assert.equal(isDate('2026-03-31'), true);
  assert.equal(isDate('2024-02-29'), true);
  for (const value of ['2026-02-29', '2026-13-01', '', null]) assert.equal(isDate(value), false);
});
test('settlement account types are recognized', () => {
  for (const kind of ['father', 'ami', 'nani']) assert.equal(isAccountKind(kind), true);
  assert.equal(isAccountKind('unknown'), false);
});
