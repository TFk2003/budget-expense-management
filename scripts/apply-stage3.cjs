// Run explicitly against the intended database after reviewing db/stage3_accounts.sql.
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: '.env.local', quiet: true });
const { Client } = require('pg');
async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(fs.readFileSync(path.join(__dirname, '../db/stage3_accounts.sql'), 'utf8'));
    process.stdout.write('Stage 3 tables are ready. Existing wallet data was not changed.\n');
  } finally { await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
