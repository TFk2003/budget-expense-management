# Stage 11 financial verification

Stage 11 adds an end-to-end financial scenario, a read-only ledger checker and repeatable test commands. It does not import Excel transactions or change balances.

## Run automated checks

    Set-Location 'E:\Budget App\budget-app'
    npm test
    npm run check:types
    npm run build

The financial scenario covers personal spending, salary, transfers, Father and Ami expenses and receipts, both signs of the month-end Ami adjustment, Nani advances and repayments, and the combined Father report. It checks independently calculated closing balances and tests detection of incorrect postings.

## Check an existing database ledger

Back up your database and select the intended database connection. The checker opens a read-only, repeatable-read transaction. It does not alter entries or import anything.

    node scripts/check-ledger.cjs --owner USER_ID --env-local

Replace USER_ID with the editor's numeric user ID. Run separately for each editor. Without --env-local the command uses the explicitly set DATABASE_URL. Existing environment variables take precedence over .env.local.

A passed result means the active ledger entries follow the implemented posting rules, including signed Ami settlements and Nani total exclusion. A failed result lists event IDs or account IDs for review. Exit codes are 0 for pass, 1 for financial findings and 2 for a command or database error. The checker does not prove that an Excel row was classified correctly or that a real-world balance is accurate. Use Stage 10 reconciliation and actual statements for those checks.

## Acceptance sequence

1. Run the automated checks.
2. Verify opening balances and the account mapping against the source records.
3. Review Stage 10 rows, resolve discrepancies, and run its offline plan. Import only a fully reconciled period into a backed-up test database first.
4. Run the read-only checker for each editor and compare the monthly report with Excel.
5. Confirm the Father view contains only approved Father-related activity and compare each person's balance.
6. Close months in order only after the balances agree. Review actual physical account balances before closing.

No live database check or historical import is performed by the automated test suite.
