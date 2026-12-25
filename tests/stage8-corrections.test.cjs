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
const replay = load('ami-replay', { './budget-rules': rules });
const m = (id, kind, change) => ({ id, kind, change });
test('correcting a prior expense changes the March transfer to Father', () => {
  const result = replay.replayAmi([m(1, 'opening_balance', '0'), m(2, 'ami_expense', '80'),
    m(3, 'ami_received', '-30'), m(4, 'ami_settlement', '-50')]);
  assert.deepEqual(result, [{ id: 4, amount: '50.00', amiChange: '-50.00', fatherChange: '50.00' }]);
});
test('negative balances and subsequent months recalculate independently', () => {
  const result = replay.replayAmi([m(1, 'opening_balance', '0'), m(2, 'ami_received', '-2000'),
    m(3, 'ami_settlement', '0'), m(4, 'ami_expense', '120.25'), m(5, 'ami_settlement', '0')]);
  assert.deepEqual(result, [
    { id: 3, amount: '-2000.00', amiChange: '2000.00', fatherChange: '-2000.00' },
    { id: 5, amount: '120.25', amiChange: '-120.25', fatherChange: '120.25' }
  ]);
});
test('deleting a settlement carries its balance into the next settlement', () => {
  const result = replay.replayAmi([m(1, 'opening_balance', '50'), m(2, 'ami_expense', '25'),
    m(4, 'ami_received', '-10'), m(5, 'ami_settlement', '0')]);
  assert.equal(result[0].amount, '65.00');
});
test('replay ignores previous calculated settlement amounts and preserves cents', () => {
  const result = replay.replayAmi([m(1, 'opening_balance', '0.10'), m(2, 'ami_expense', '0.20'),
    m(3, 'ami_settlement', '-999'), m(4, 'ami_settlement', '999')]);
  assert.equal(result[0].amount, '0.30');
  assert.equal(result[1].amount, '0.00');
});
