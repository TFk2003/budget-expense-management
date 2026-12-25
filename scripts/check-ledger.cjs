const { auditLedger } = require('./ledger-audit.cjs');
function options(args) {
  let owner, envLocal = false;
  for (let i=0; i<args.length; i++) {
    if (args[i]==='--owner' && args[i+1]) owner=Number(args[++i]);
    else if (args[i]==='--env-local') envLocal=true;
    else throw new Error('Usage: node scripts/check-ledger.cjs --owner USER_ID [--env-local]');
  }
  if (!Number.isSafeInteger(owner) || owner<1 || owner>2147483647)
    throw new Error('Supply a valid editor user ID with --owner.');
  return { owner, envLocal };
}
async function main() {
  const { owner, envLocal } = options(process.argv.slice(2));
  if (envLocal) require('dotenv').config({path:'.env.local',quiet:true});
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL or use --env-local.');
  const { Client } = require('pg');
  const client = new Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const user = await client.query("SELECT id FROM users WHERE id=$1 AND role='editor'",[owner]);
    if (!user.rows.length) throw new Error('Editor not found.');
    const accountRows = await client.query(
      'SELECT id,kind,include_in_total FROM budget_accounts WHERE owner_user_id=$1 ORDER BY id',[owner]);
    const accounts = accountRows.rows.map(a=>({id:a.id,kind:a.kind,includeInTotal:a.include_in_total}));
    const eventRows = await client.query(
      "SELECT id,kind,to_char(effective_date,'YYYY-MM-DD') AS date,amount::text,income_kind FROM budget_events "+
      'WHERE owner_user_id=$1 AND voided_at IS NULL ORDER BY effective_date,id',[owner]);
    const entryRows = await client.query(
      'SELECT e.event_id,e.account_id,e.change_amount::text AS change FROM budget_account_entries e '+
      'JOIN budget_events v ON v.id=e.event_id WHERE v.owner_user_id=$1 AND v.voided_at IS NULL ORDER BY e.event_id,e.account_id',[owner]);
    const entries = new Map();
    for (const e of entryRows.rows) {
      if (!entries.has(e.event_id)) entries.set(e.event_id,[]);
      entries.get(e.event_id).push({accountId:e.account_id,change:e.change});
    }
    const events = eventRows.rows.map(e=>({id:e.id,kind:e.kind,date:e.date,amount:e.amount,
      incomeKind:e.income_kind,entries:entries.get(e.id)||[]}));
    const result = auditLedger(accounts,events);
    if (!accounts.length) result.issues.push({eventId:null,message:'No accounts to check.'});
    await client.query('COMMIT');
    console.log(JSON.stringify({owner,accountsChecked:accounts.length,eventsChecked:events.length,
      passed:result.issues.length===0,issues:result.issues},null,2));
    if (result.issues.length) process.exitCode=1;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { await client.end(); }
}
main().catch(error=>{console.error(error.message);process.exitCode=2;});
