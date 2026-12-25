# Stage 8 corrections
Review db/stage8_corrections.sql, then apply it to the intended database after Stages 3 and 4.

    node scripts/apply-stage8.cjs

The app now requires the Stage 8 columns. The migration has not been run against the configured database during development.

Open /accounts/transactions to edit or delete entries. Deletion reverses the account entries and preserves a revision record. Edits and deletions recalculate affected Ami settlements in chronological order. Opening balances are managed in Accounts setup.

Run node --test tests/stage8-corrections.test.cjs for the replay tests. Live database integration and historical reconciliation remain to be verified.
