// Review and plan locally by default. --apply is required to write to PostgreSQL.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  module._compile(js, filename);
};
const rules = require('../src/lib/budget-rules.ts');
const { assertOpenDates } = require('../src/lib/month-closures.ts');
const correction = require('../src/lib/budget-corrections.ts');
const { reportUnits } = require('../src/lib/monthly-report.ts');

const names = ['wallet','bank','home','trade','father','ami','nani'];
const kinds = { wallet:'cash', bank:'bank', home:'home', trade:'trade', father:'father', ami:'ami', nani:'nani' };
const virtual = names.map((name, i) => ({ id:i+1, kind:kinds[name], openingDate:'0001-01-01' }));
function fail(message) { throw new Error(message); }
function argsOf(argv) {
  const out = {};
  for (let i=0; i<argv.length; i++) {
    const key=argv[i];
    if (['--apply','--allow-partial','--env-local'].includes(key)) out[key.slice(2)]=true;
    else if (['--bundle','--owner','--from','--to','--map'].includes(key) && argv[i+1] && !argv[i+1].startsWith('--'))
      out[key.slice(2)] = argv[++i];
    else fail('Unknown or incomplete argument: '+key);
  }
  if (!out.bundle || !/^[1-9]\d*$/.test(out.owner || '') ||
      !/^\d{4}-\d{2}$/.test(out.from || '') || !/^\d{4}-\d{2}$/.test(out.to || '') ||
      !require('../src/lib/budget-accounts.ts').isDate(out.from+'-01') ||
      !require('../src/lib/budget-accounts.ts').isDate(out.to+'-01') || out.from > out.to)
    fail('Usage: --bundle DIR --owner TALHA_USER_ID --from YYYY-MM --to YYYY-MM [--map FILE] [--apply] [--allow-partial] [--env-local]');
  out.owner=Number(out.owner);
  if (!Number.isSafeInteger(out.owner)) fail('Invalid owner ID.');
  return out;
}
function csv(text) {
  text=text.replace(/^\uFEFF/,'');
  const rows=[]; let row=[], field='', quoted=false;
  for (let i=0; i<text.length; i++) {
    const c=text[i];
    if (quoted) {
      if (c==='"' && text[i+1]==='"') { field+='"'; i++; }
      else if (c==='"') quoted=false;
      else field+=c;
    } else if (c==='"' && !field) quoted=true;
    else if (c===',') { row.push(field); field=''; }
    else if (c==='\n' || c==='\r') {
      if(c==='\r' && text[i+1]==='\n') i++;
      row.push(field); if(row.some(Boolean)) rows.push(row); row=[]; field='';
    } else field+=c;
  }
  if (quoted) fail('Unclosed CSV quote.');
  row.push(field); if(row.some(Boolean)) rows.push(row);
  const head=rows.shift() || [];
  return rows.map(r => Object.fromEntries(head.map((h,i)=>[h.trim(),r[i] || ''])));
}
function keyFor(seed) {
  const b=crypto.createHash('sha256').update(seed).digest().subarray(0,16);
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  const h=b.toString('hex');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
function accountName(name) {
  const n=String(name || '').trim().toLowerCase();
  if (!names.includes(n)) fail('Unknown account label: '+name);
  return n;
}
function inputFor(part, row, requestKey) {
  const kind=part.kind;
  return rules.parseBudgetInput({
    kind, date:row.date, description:row.description, amount:kind==='ami_settlement' ? '' : part.amount,
    accountId:kind==='ami_settlement' ? null : virtual.find(a=>a.id===names.indexOf(accountName(part.account))+1).id,
    targetAccountId:kind==='transfer' ? virtual[names.indexOf(accountName(part.target))].id : null,
    categoryId:null, incomeKind:kind==='income' ? part.income_kind : null, requestKey
  });
}
function checkDelta(record, postings) {
  const actual=new Map();
  for(const p of postings) {
    const name=names[p.accountId-1];
    actual.set(name,(actual.get(name)||BigInt(0))+p.cents);
  }
  for(const [name, value] of Object.entries(record.deltas)) {
    if ((actual.get(name)||BigInt(0))!==rules.cents(value))
      fail(record.source_id+': proposed entries do not match Excel '+name+' change.');
    actual.delete(name);
  }
  for(const [name, value] of actual) {
    if(value!==BigInt(0) && !(name==='nani' && record.allowNani))
      fail(record.source_id+': unexpected change to '+name+'.');
  }
}
function prepare(args) {
  const dir=path.resolve(args.bundle);
  const bundle=JSON.parse(fs.readFileSync(path.join(dir,'preview.json'),'utf8'));
  if(bundle.version!==1) fail('Unsupported preview version.');
  for(const file of Object.values(bundle.files)) {
    const hash=crypto.createHash('sha256').update(fs.readFileSync(file.path)).digest('hex');
    if(hash!==file.sha256) fail('Workbook changed since preview: '+file.name+'. Generate a new preview.');
  }
  const review=csv(fs.readFileSync(path.join(dir,'review.csv'),'utf8'));
  const records=new Map(bundle.records.map(r=>[r.source_id,r]));
  const seen=new Set(), selected=[], problems=[];
  for(const row of review) {
    const r=records.get(row.source_id);
    if(!r || seen.has(row.source_id)) fail('Unknown or duplicate source row: '+row.source_id);
    seen.add(row.source_id);
    if(r.month<args.from || r.month>args.to) continue;
    const decision=row.approve.trim().toLowerCase();
    if(r.source==='legacy') { if(decision==='yes') fail('Legacy sheet is reference only.'); continue; }
    if(decision!=='yes') {
      if(r.source==='personal' && (decision!=='skip' || !row.skip_reason.trim()))
        problems.push(r.source_id+': unresolved review');
      continue;
    }
    const owner=r.source==='personal' ? args.owner : Number(row.owner_id);
    if(!Number.isSafeInteger(owner) || owner<=0) fail(r.source_id+': select an owner ID.');
    if(r.source==='father' && !row.duplicate_reason.trim())
      fail(r.source_id+': document the owner and duplicate check in duplicate_reason.');
    if(r.source==='personal' && (!Object.keys(r.deltas).length || !r.date))
      fail(r.source_id+': no usable balance/date evidence.');
    if(row.date!==r.date && !row.skip_reason.trim()) fail(r.source_id+': explain the date correction in skip_reason.');
    const parts=row.parts_json.trim() ? JSON.parse(row.parts_json) : [row];
    if(!Array.isArray(parts) || !parts.length) fail(r.source_id+': invalid parts_json.');
    const expenseKinds=['personal_expense','father_expense','ami_expense','nani_expense'];
    const receiptKinds=['father_received','ami_received','nani_received'];
    if(parts.length>1 && !parts.every(p=>expenseKinds.includes(p.kind)) && !parts.every(p=>receiptKinds.includes(p.kind)))
      fail(r.source_id+': split only expenses or only receipts.');
    if(r.source==='father' && parts.some(p=>!['father_expense','father_received'].includes(p.kind)))
      fail(r.source_id+': Father references can only become Father expenses or transfers.');
    if(!parts.some(p=>p.kind==='ami_settlement')) {
      const total=parts.reduce((n,p)=>n+rules.cents(String(p.amount)),BigInt(0));
      const original=rules.cents(r.amount);
      if(total!==(original<BigInt(0)?-original:original)) fail(r.source_id+': parts must equal the source amount.');
    }
    const file=bundle.files[r.source];
    const planned=parts.map((part,i)=>{
      const requestKey=keyFor([file.sha256,r.sheet,r.row,owner,i].join('|'));
      const input=inputFor(part,row,requestKey);
      const balance=input.kind==='ami_settlement' ? (r.deltas.father || '0') : '0';
      return {input, postings:rules.planPostings(input,virtual,balance)};
    });
    const evidence={...r,allowNani:planned.some(p=>['nani_expense','nani_received'].includes(p.input.kind))};
    if(r.source==='personal') checkDelta(evidence,planned.flatMap(p=>p.postings));
    selected.push({record:r,owner,file,planned,payload:planned.map(p=>p.input)});
  }
  for(const r of bundle.records) if(r.source==='personal' && r.month>=args.from && r.month<=args.to && !seen.has(r.source_id))
    problems.push(r.source_id+': missing review row');
  const summaries=bundle.summaries.filter(s=>s.month>=args.from && s.month<=args.to);
  for(const s of summaries) {
    if(s.issues?.length) problems.push(s.sheet+': '+s.issues.length+' unlabelled balance issues');
    if(Object.keys(s.unexplained || {}).length) problems.push(s.sheet+': unexplained account changes');
    if(Object.keys(s.carry_differences || {}).length) problems.push(s.sheet+': opening differs from previous closing');
  }
  if(selected.some(r=>r.record.source==='father' && r.owner!==args.owner))
    problems.push('Father references assigned to another owner lack a personal workbook for reconciliation.');
  if(!selected.length) fail('No approved rows in the selected range.');
  if(problems.length && (args.apply || !args['allow-partial'])) fail('Incomplete review: '+problems.length+' issues. First: '+problems.slice(0,4).join('; '));
  return {selected,summaries,problems};
}
async function runDatabase(args, plan) {
  if(args['env-local']) require('dotenv').config({path:'.env.local',quiet:true});
  if(!process.env.DATABASE_URL) fail('Set DATABASE_URL explicitly or use --env-local.');
  const {Client}=require('pg');
  const client=new Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
  await client.connect();
  try {
    await client.query('BEGIN');
    const owners=[...new Set(plan.selected.map(r=>r.owner))].sort((a,b)=>a-b);
    for(const owner of owners) {
      await client.query('SELECT pg_advisory_xact_lock(428310, $1::integer)',[owner]);
      const user=await client.query("SELECT id FROM users WHERE id=$1 AND role='editor'",[owner]);
      if(!user.rows.length) fail('Editor not found: '+owner);
    }
    const map=args.map ? JSON.parse(fs.readFileSync(args.map,'utf8')) : {};
    const accountMaps=new Map();
    for(const owner of owners) {
      const rows=await client.query('SELECT id,name,kind FROM budget_accounts WHERE owner_user_id=$1',[owner]);
      const ids={};
      for(const name of names) {
        const configured=map[String(owner)]?.[name];
        const matches=rows.rows.filter(a=>configured ? a.name.toLowerCase()===String(configured).toLowerCase()
          : a.name.toLowerCase()===name || (name==='wallet' && a.kind==='cash' && a.name.toLowerCase()==='wallet'));
        if(matches.length===1) {
          if(matches[0].kind!==kinds[name]) fail('Account kind mismatch for '+name+' and owner '+owner);
          if(Object.values(ids).some(a=>a.id===matches[0].id)) fail('Two source accounts map to one ledger account.');
          ids[name]=matches[0];
        }
      }
      accountMaps.set(owner,ids);
    }
    const sorted=plan.selected.slice().sort((a,b)=>a.payload[0].date.localeCompare(b.payload[0].date) || a.record.row-b.record.row);
    let imported=0, skipped=0;
    for(const item of sorted) {
      const {record:r,owner,file,planned,payload}=item;
      const priorFile=await client.query('SELECT 1 FROM budget_import_rows WHERE owner_user_id=$1 AND source_file=$2 AND source_sha256<>$3 LIMIT 1',[owner,file.name,file.sha256]);
      if(priorFile.rows.length) fail('A different version of '+file.name+' was already imported. Reconcile it manually.');
      const prior=await client.query('SELECT id, payload=$5::jsonb AS same FROM budget_import_rows WHERE owner_user_id=$1 AND source_sha256=$2 AND source_sheet=$3 AND source_row=$4',
        [owner,file.sha256,r.sheet,r.row,JSON.stringify(payload)]);
      if(prior.rows.length) {
        if(!prior.rows[0].same) fail(r.source_id+': previously imported with different values.');
        skipped++; continue;
      }
      await assertOpenDates(client,owner,[payload[0].date]);
      const accountRows=await correction.loadRuleAccounts(client,owner);
      const ids=accountMaps.get(owner);
      const row=await client.query('INSERT INTO budget_import_rows (owner_user_id,source_file,source_sha256,source_sheet,source_row,payload) VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING id',
        [owner,file.name,file.sha256,r.sheet,r.row,JSON.stringify(payload)]);
      for(const part of planned) {
        const input=part.input;
        const remap=id=>{
          if(id===null) return null;
          const name=names[id-1], a=ids[name];
          if(!a || a.kind!==kinds[name]) fail(r.source_id+': missing or mismatched '+name+' account for owner '+owner);
          return a.id;
        };
        const dbInput={...input,accountId:remap(input.accountId),targetAccountId:remap(input.targetAccountId)};
        await correction.validateEventDetails(client,owner,dbInput);
        const balance=input.kind==='ami_settlement' ? (r.deltas.father || '0') : '0';
        const postings=rules.planPostings(dbInput,accountRows,balance);
        const event=await client.query(
          'INSERT INTO budget_events (owner_user_id,kind,effective_date,description,amount,income_kind,request_key,request_data) VALUES ($1,$2,$3::date,$4,$5::numeric,$6,$7::uuid,$8::jsonb) RETURNING id',
          [owner,input.kind,input.date,input.description,input.kind==='ami_settlement'?balance:input.amount,input.incomeKind,input.requestKey,JSON.stringify(input)]);
        await correction.insertPostings(client,event.rows[0].id,postings);
        await client.query('INSERT INTO budget_import_events (import_row_id,event_id) VALUES ($1,$2)',[row.rows[0].id,event.rows[0].id]);
      }
      imported++;
    }
    for(const owner of owners) await correction.rebuildAmiSettlements(client,owner);
    // Verify the final stored postings, including recalculated settlements, against each personal source row.
    for(const item of sorted.filter(x=>x.record.source==='personal')) {
      const r=item.record, ids=accountMaps.get(item.owner);
      const result=await client.query(
        'SELECT a.id, sum(e.change_amount)::text AS change FROM budget_import_rows i JOIN budget_import_events l ON l.import_row_id=i.id '+
        'JOIN budget_account_entries e ON e.event_id=l.event_id JOIN budget_accounts a ON a.id=e.account_id '+
        'WHERE i.owner_user_id=$1 AND i.source_sha256=$2 AND i.source_sheet=$3 AND i.source_row=$4 GROUP BY a.id',
        [item.owner,item.file.sha256,r.sheet,r.row]);
      const byId=new Map(result.rows.map(x=>[x.id,reportUnits(x.change)]));
      for(const [name,value] of Object.entries(r.deltas)) {
        if(!ids[name] || (byId.get(ids[name].id)||BigInt(0))!==reportUnits(value))
          fail(r.source_id+': stored '+name+' does not match Excel. Rolling back.');
      }
    }
    const differences=[];
    for(const s of plan.summaries) {
      const ids=accountMaps.get(args.owner);
      if(!ids) { differences.push(s.sheet+': no personal owner account mapping'); continue; }
      for(const [name,closing] of Object.entries(s.closing)) {
        const a=ids[name];
        if(!a) { differences.push(s.sheet+' '+name+': account mapping missing'); continue; }
        const q=await client.query(
          "SELECT COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < $2::date OR (v.kind='opening_balance' AND v.effective_date < ($2::date + interval '1 month'))),0)::text AS opening, "+
          "COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < ($2::date + interval '1 month')),0)::text AS closing "+
          'FROM budget_account_entries e JOIN budget_events v ON v.id=e.event_id WHERE e.account_id=$1 AND v.voided_at IS NULL',
          [a.id,s.month+'-01']);
        if(reportUnits(q.rows[0].opening)!==reportUnits(s.opening[name] || '0') ||
           reportUnits(q.rows[0].closing)!==reportUnits(closing))
          differences.push(s.sheet+' '+name+': Excel '+(s.opening[name]||'0')+' → '+closing+
            ', ledger '+q.rows[0].opening+' → '+q.rows[0].closing);
      }
    }
    if(differences.length)
      fail('Monthly reconciliation failed. Rolling back. '+differences.slice(0,8).join('; '));
    await client.query('COMMIT');
    console.log(JSON.stringify({importedRows:imported,alreadyImported:skipped,unresolved:plan.problems,monthlyDifferences:differences},null,2));
  } catch(error) { await client.query('ROLLBACK'); throw error; }
  finally { await client.end(); }
}
async function main() {
  const args=argsOf(process.argv.slice(2)), plan=prepare(args);
  console.log(JSON.stringify({mode:args.apply?'apply':'offline preview',approvedRows:plan.selected.length,
    plannedEvents:plan.selected.reduce((n,r)=>n+r.planned.length,0),unresolved:plan.problems.length,
    examples:plan.problems.slice(0,5)},null,2));
  if(args.apply) await runDatabase(args,plan);
  else console.log('No database connection or writes. Use --apply only after reviewing the bundle.');
}
if(require.main===module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={csv, keyFor, prepare, checkDelta, inputFor, argsOf};
