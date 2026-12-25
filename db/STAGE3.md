# Stage 3 accounts
The new accounts screen is available at /accounts. It uses continuous accounts and opening entries in new budget tables. Existing monthly wallets and transactions remain unchanged. The new screen is not yet connected to daily transactions or the Father report.

## Apply the schema
Review db/stage3_accounts.sql and select the intended PostgreSQL database in DATABASE_URL. From the project directory run:

    node scripts/apply-stage3.cjs

The script also loads .env.local if DATABASE_URL is not already set. It creates the new tables and indexes without copying or changing existing wallet data. It has not been run against your database as part of Stage 3.

## Setup
Create each account once with its opening date and signed balance. Father and Ami contribute to the personal total. Nani is excluded. Opening amounts can be corrected until the account has other activity. Use a verified starting balance and avoid re-entering history already included in it.

## Checks
Run node --test tests/stage3-accounts.test.cjs and npx tsc --noEmit --incremental false. Database integration and reconciliation still require an applied schema and a test database.
