# Stage 4 transactions
The new transaction entry screen is at /accounts/transactions, linked from /accounts. It uses the continuous accounts and does not alter the original monthly wallets or reports.

## Database setup
Review db/stage3_accounts.sql and db/stage4_transactions.sql. With the intended DATABASE_URL set, run from the project directory

    node scripts/apply-stage4.cjs

The script applies the additive Stage 3 and 4 schemas. It also adds categories.user_id if missing. It does not import existing transactions. It has not been run against the configured database during development.

## Correct existing Nani transaction postings
The Nani settlement sign correction applies to new transactions automatically. After applying the Stage 8 corrections schema, back up the intended database and run this once to correct already-saved active Nani expense and receipt postings:

    node scripts/apply-nani-settlement-signs.cjs

The migration flips only Nani-account postings still carrying the old sign, preserves archived revisions, and records a migration key so rerunning it cannot flip them again. It has not been run against the configured database during development.

## Use
Create accounts and verified opening balances first. Choose a transaction type and the actual payment or receiving account. Set up Father, Ami and Nani settlement accounts when needed. Nani-side expenses decrease the physical account and increase the Nani balance; money received from Nani increases the physical account and decreases the Nani balance. Income sources are salary, gift and prize. Transfers only move money between physical accounts.

A month-end Ami adjustment is entered explicitly with the last date of the month. It moves the signed Ami balance as of that date to Father and zeros Ami. A settled Ami period cannot receive backdated Ami entries. Corrections to settled periods will require a separate correction workflow.

## Checks
Run node --test tests/stage3-accounts.test.cjs tests/stage4-rules.test.cjs and npx tsc --noEmit --incremental false. Database integration and reconciliation need a PostgreSQL test database. Existing dashboard and Father report integration are later stages.
