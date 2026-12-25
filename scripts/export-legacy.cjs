const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  const args = process.argv.slice(2);
  const owner = Number(args[args.indexOf('--owner') + 1]);
  const output = args[args.indexOf('--out') + 1];
  if (!args.includes('--owner') || !Number.isSafeInteger(owner) || owner < 1 ||
      !args.includes('--out') || !output || output.startsWith('--'))
    throw new Error('Usage: node scripts/export-legacy.cjs --owner USER_ID --out FILE [--env-local]');
  if (args.includes('--env-local')) require('dotenv').config({path:'.env.local',quiet:true});
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL or use --env-local.');
  const { Client } = require('pg');
  const client = new Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
  await client.connect();
  const data = { owner, exportedAt:new Date().toISOString(), tables:{}, missing:[] };
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const user = await client.query('SELECT id FROM users WHERE id=$1',[owner]);
    if (!user.rows.length) throw new Error('User not found.');
    const queries = {
      wallets:'SELECT * FROM wallets WHERE user_id=$1 ORDER BY id',
      transactions:'SELECT * FROM transactions WHERE user_id=$1 ORDER BY date,id',
      balance_sheet_entries:'SELECT * FROM balance_sheet_entries WHERE user_id=$1 ORDER BY date,id',
      opening_balances:'SELECT * FROM opening_balances WHERE user_id=$1 ORDER BY month',
      categories:'SELECT * FROM categories WHERE user_id=$1 OR user_id IS NULL ORDER BY id'
    };
    for (const [table,query] of Object.entries(queries)) {
      const exists = await client.query('SELECT to_regclass($1) IS NOT NULL AS present',[table]);
      if (!exists.rows[0].present) { data.missing.push(table); continue; }
      data.tables[table] = (await client.query(query,[owner])).rows;
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { await client.end(); }
  await fs.writeFile(path.resolve(output), JSON.stringify(data,null,2)+'\n', {flag:'wx'});
  console.log('Legacy export saved to '+path.resolve(output));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
