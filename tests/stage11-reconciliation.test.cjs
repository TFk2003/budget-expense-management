const test = require('node:test');
const assert = require('node:assert/strict');
const {rules,replay,report,family} = require('../scripts/load-budget-modules.cjs');
const {auditLedger} = require('../scripts/ledger-audit.cjs');

const accounts = [
  {id:1,kind:'cash',includeInTotal:true}, {id:2,kind:'bank',includeInTotal:true},
  {id:3,kind:'father',includeInTotal:true}, {id:4,kind:'ami',includeInTotal:true},
  {id:5,kind:'nani',includeInTotal:false}
];
const opening = ['1000','500','200','0','-20'];
const openingEvents = accounts.map((a,i)=>({id:i+1,kind:'opening_balance',date:'2026-03-01',
  amount:null,incomeKind:null,entries:[{accountId:a.id,change:opening[i]}]}));
function scenario() {
  const events=structuredClone(openingEvents);
  const ruleAccounts=accounts.map(a=>({...a,openingDate:'2026-03-01'}));
  const add=(kind,date,amount,accountId=null,targetAccountId=null,settlement='0',incomeKind=null)=>{
    const id=events.length+1;
    const input=rules.parseBudgetInput({kind,date,amount:kind==='ami_settlement'?'':amount,
      accountId,targetAccountId,incomeKind,categoryId:null,description:kind,
      requestKey:'00000000-0000-4000-8000-'+String(id).padStart(12,'0')});
    const entries=rules.planPostings(input,ruleAccounts,settlement)
      .map(p=>({accountId:p.accountId,change:rules.decimal(p.cents)}));
    events.push({id,kind,date,amount,incomeKind,entries});
  };
  add('personal_expense','2026-03-02','100',1);
  add('father_expense','2026-03-03','120',2);
  add('father_received','2026-03-04','50',1);
  add('ami_received','2026-03-05','300',2);
  add('ami_expense','2026-03-06','80',1);
  add('nani_expense','2026-03-07','40',1);
  add('nani_received','2026-03-08','25',2);
  add('income','2026-03-09','200',2,null,'0','salary');
  add('transfer','2026-03-10','100',2,1);
  add('ami_settlement','2026-03-31','-220',null,null,'-220');
  add('ami_expense','2026-04-01','60',1);
  add('ami_settlement','2026-04-30','60',null,null,'60');
  return events;
}
function balancesAt(events,date) {
  const totals=new Map(accounts.map(a=>[a.id,0n]));
  for(const e of events.filter(e=>e.date<=date)) for(const p of e.entries)
    totals.set(p.accountId,totals.get(p.accountId)+rules.cents(p.change));
  return accounts.map(a=>({...a,balance:rules.decimal(totals.get(a.id))}));
}
test('complete ledger reconciles both signs of Ami settlement and excludes Nani from totals',()=>{
  const events=scenario();
  assert.deepEqual(auditLedger(accounts,events).issues,[]);
  const march=balancesAt(events,'2026-03-31');
  assert.deepEqual(march.map(a=>a.balance),['930.00','805.00','50.00','0.00','-5.00']);
  const april=balancesAt(events,'2026-04-30');
  assert.deepEqual(april.map(a=>a.balance),['870.00','805.00','110.00','0.00','-5.00']);
  assert.deepEqual(auditLedger(accounts,events).balances.map(a=>a.balance),april.map(a=>a.balance));
  const movements=events.filter(e=>e.entries.some(p=>p.accountId===4))
    .map(e=>({id:e.id,kind:e.kind,change:e.entries.find(p=>p.accountId===4).change}));
  assert.deepEqual(replay.replayAmi(movements).map(s=>s.amount),['-220.00','60.00']);
});
test('monthly report matches independently calculated balances and expense classes',()=>{
  const events=scenario();
  const close=balancesAt(events,'2026-03-31');
  const rows=close.map((a,i)=>({...a,name:a.kind,opening:opening[i],setup:'0',
    activity:rules.decimal(rules.cents(a.balance)-rules.cents(opening[i])),closing:a.balance}));
  const reportEvents=events.filter(e=>e.kind!=='opening_balance')
    .map(e=>({...e,description:e.kind,category:null}));
  const result=report.buildMonthlyReport('2026-03',rows,reportEvents);
  assert.equal(result.opening,'1700.00');
  assert.equal(result.closing,'1785.00');
  assert.equal(result.income,'200.00');
  assert.equal(result.spending,'100.00');
  assert.equal(result.fatherExpenses,'120.00');
  assert.equal(result.amiExpenses,'80.00');
  assert.equal(result.naniExpenses,'40.00');
  assert.equal(result.naniReceived,'25.00');
  assert.equal(result.adjustments,'-220.00');
});
test('combined Father view contains only shared Father movements',()=>{
  const events=scenario();
  const shared=events.flatMap(e=>e.entries.filter(p=>p.accountId===3)
    .map(p=>({id:e.id,ownerId:1,date:e.date,kind:e.kind,change:p.change,description:e.kind,category:null})));
  shared.push({id:100,ownerId:2,date:'2026-03-01',kind:'opening_balance',change:'80',description:'opening',category:null});
  const result=family.buildFamilyDashboard('2026-03',[{id:1,name:'Me',status:'approved'},
    {id:2,name:'Brother',status:'approved'}],shared);
  assert.equal(result.summary.closing,'130.00');
  assert.equal(result.summary.expenses,'120.00');
  assert.equal(result.summary.received,'50.00');
  assert.equal(result.summary.adjustments,'-220.00');
  assert.ok(result.rows.every(r=>['opening_balance','father_expense','father_received','ami_settlement'].includes(r.kind)));
});
test('audit detects wrong signs, amounts, missing openings, and incorrect settlement',()=>{
  const wrong=scenario();
  wrong.find(e=>e.kind==='father_expense').entries[1].change='-120';
  assert.ok(auditLedger(accounts,wrong).issues.some(i=>i.message.includes('financial rules')));
  const settlement=scenario();
  settlement.find(e=>e.kind==='ami_settlement').amount='220';
  assert.ok(auditLedger(accounts,settlement).issues.some(i=>i.message.includes('Settlement amount')));
  assert.ok(auditLedger(accounts,scenario().filter(e=>e.id!==1)).issues.length);
  assert.ok(auditLedger(accounts.map(a=>a.kind==='nani'?{...a,includeInTotal:true}:a),scenario()).issues.length);
});
test('audit rejects missing income source and duplicate entries',()=>{
  const events=scenario();
  events.find(e=>e.kind==='income').incomeKind=null;
  events[5].entries.push({...events[5].entries[0]});
  const issues=auditLedger(accounts,events).issues;
  assert.ok(issues.some(i=>i.message.includes('salary')));
  assert.ok(issues.some(i=>i.message.includes('Duplicate')));
});
