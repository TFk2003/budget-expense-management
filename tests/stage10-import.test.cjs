const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {csv,keyFor,prepare,argsOf,checkDelta} = require('../scripts/import-excel.cjs');

test('CSV preserves quotes, commas and newlines', () => {
  assert.deepEqual(csv('\uFEFFa,b\r\n"hello, world","a""b\nc"\r\n'), [{a:'hello, world',b:'a"b\nc'}]);
  assert.throws(()=>csv('a\n"unfinished'),/Unclosed/);
});
test('request keys are stable UUIDs and invalid dates are rejected', () => {
  assert.equal(keyFor('x'),keyFor('x'));
  assert.match(keyFor('x'),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.throws(()=>argsOf(['--bundle','x','--owner','1','--from','2026-13','--to','2026-13']));
});
test('personal evidence rejects extra movements, allowing Nani memo only explicitly', () => {
  const p=[{accountId:1,cents:-100n},{accountId:5,cents:100n}];
  checkDelta({source_id:'x',deltas:{wallet:'-1.00',father:'1.00'}},p);
  assert.throws(()=>checkDelta({source_id:'x',deltas:{wallet:'-1.00'}},p));
  const n=[{accountId:1,cents:-100n},{accountId:7,cents:-100n}];
  assert.throws(()=>checkDelta({source_id:'x',deltas:{wallet:'-1.00'}},n));
  checkDelta({source_id:'x',deltas:{wallet:'-1.00'},allowNani:true},n);
});
test('review must be approved and match workbook evidence and hash', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'budget-stage10-'));
  try {
    const source=path.join(dir,'source.xlsx'); fs.writeFileSync(source,'sample');
    const hash=crypto.createHash('sha256').update('sample').digest('hex');
    const record={source_id:'personal|March 2026|3',source:'personal',sheet:'March 2026',row:3,
      month:'2026-03',date:'2026-03-10',amount:'100.00',deltas:{wallet:'-100.00',father:'100.00'}};
    const bundle={version:1,files:{personal:{path:source,name:'source.xlsx',sha256:hash}},records:[record],
      summaries:[{sheet:'March 2026',month:'2026-03',issues:[],unexplained:{},carry_differences:{}}]};
    fs.writeFileSync(path.join(dir,'preview.json'),JSON.stringify(bundle));
    const writeReview=(decision,kind)=>fs.writeFileSync(path.join(dir,'review.csv'),
      'source_id,approve,kind,date,description,amount,account,target,income_kind,parts_json,skip_reason\n'+
      record.source_id+','+decision+','+kind+',2026-03-10,Expense,100.00,wallet,,,,\n');
    const args=argsOf(['--bundle',dir,'--owner','1','--from','2026-03','--to','2026-03']);
    writeReview('review','father_expense'); assert.throws(()=>prepare(args),/No approved/);
    writeReview('yes','father_expense'); assert.equal(prepare(args).selected.length,1);
    writeReview('yes','personal_expense'); assert.throws(()=>prepare(args),/father/);
    writeReview('yes','father_expense'); fs.writeFileSync(source,'changed');
    assert.throws(()=>prepare(args),/Workbook changed/);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
