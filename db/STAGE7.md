# Stage 7 family dashboard
Father can open /family-dashboard from the existing Father view. Request a connection for each brother. Each brother approves or declines from the personal dashboard. The existing sharing relationship table is used.

Only approved owners’ Father-related entries are included. The report shows separate and combined balances, expenses, transfers and signed month-end adjustments. Person and category filters affect the ledger display. Summary cards and running balances cover all approved entries.

No new budget migration is required beyond Stages 3 and 4. The dashboard uses the continuous accounts and does not import legacy transactions. Live PostgreSQL and Excel reconciliation remain to be verified.

Run node --test tests/stage7-family-dashboard.test.cjs for the combined ledger checks.
