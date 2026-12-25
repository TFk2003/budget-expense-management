// Run explicitly against the intended database. Existing wallet data is not migrated.
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: '.env.local', quiet: true });
const { Client } = require('pg');
async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    for (const name of ['stage3_accounts.sql', 'stage4_transactions.sql'])
      await client.query(fs.readFileSync(path.join(__dirname, '../db', name), 'utf8'));
    process.stdout.write('Stage 3 and 4 tables are ready. Existing wallet data is unchanged.\n');
  } finally { await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
