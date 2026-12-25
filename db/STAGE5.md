# Stage 5 Father balance
Open /accounts/father from Accounts setup. Each editor sees their own signed Father balance and monthly ledger. Father-related expenses increase the balance, receipts from Father decrease it, and Ami adjustments use the signed amount agreed in March 2026.

The ledger includes opening setup, expenses, receipts and adjustments. Other changes are shown separately if present. The quick actions open the Stage 4 transaction form with the appropriate type selected.

This stage uses the Stage 3 and 4 tables. It adds no migration and does not import or change existing wallet data. The combined Father viewer is planned for Stage 7.

Run node --test tests/stage5-father-ledger.test.cjs for the ledger checks. Live PostgreSQL reconciliation remains pending until the earlier migrations are applied to a test database.
