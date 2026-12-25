# Stage 6 personal dashboard
Open /accounts/dashboard from Accounts setup or the existing dashboard. The selected month shows account opening and closing balances, personal spending, income sources and separate family settlements. Nani is excluded from the personal total. Transfers and family settlements do not count as personal spending or income.

The dashboard reads the continuous accounts created in Stages 3 and 4. It does not import legacy wallet data or change the old dashboard calculations. Apply the earlier migrations to the intended test database before checking live results. See db/STAGE4.md.

Run node --test tests/stage6-personal-dashboard.test.cjs and npx tsc --noEmit --incremental false. PostgreSQL integration and Excel reconciliation remain pending.
