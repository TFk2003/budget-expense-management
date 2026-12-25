# Stage 9 monthly reports and closing
Review db/stage9_closing.sql, then apply it to the intended database after Stage 8.

    node scripts/apply-stage9.cjs

The application now requires the Stage 9 table. This migration has not been applied to your configured database during development.

Open /accounts/reports from the personal dashboard. Reports show account roll-forwards, income, spending and family activity. Close completed months in order starting with the first opening month. Closing records a snapshot and automatically posts the Ami-to-Father adjustment when applicable. The next month's opening balances are derived from the ledger.

Actual account balances are optional. Entered amounts must match the recorded closing balances. A mismatch leaves the month open. Only the latest closed month can be reopened, with an optional reason. The recorded Ami adjustment remains and is recalculated if affected by a correction.

Run node --test tests/stage9-monthly-report.test.cjs for the report tests. Live PostgreSQL closing and Excel reconciliation remain to be verified.
