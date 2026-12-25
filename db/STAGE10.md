# Stage 10 historical Excel import

## What is ready

The read-only preview reads the personal workbook and the Father and legacy workbooks. It generates a JSON evidence bundle and a CSV review sheet. The import command defaults to an offline plan. PostgreSQL writes require --apply and a fully reconciled selected period.

The personal workbook is the primary source. Father rows are references until explicitly assigned and checked for duplicates. The legacy sheet is reference only. Date, amount and proposed type matches are hints and do not establish identity.

## Prepare

Run PowerShell from the app folder.

    Set-Location 'E:\Budget App\budget-app'
    node scripts/apply-stage10.cjs

This applies the additive Stage 10 tables to DATABASE_URL from .env.local. Back up the intended database first and preferably test on a separate database. The migration creates tables only. It does not import transactions. Earlier migrations through Stage 9 must be present.

The preview already generated for this task is in the stage10-review output folder. To create a fresh bundle, use the command below and choose a NEW output directory. Regenerating in the same folder overwrites review.csv.

    python -B scripts/preview-excel.py --personal 'E:\TALHA\BUDGET APP DATA\total money new.xlsx' --father 'E:\TALHA\BUDGET APP DATA\Monthly Expense Sheet (Father).xlsx' --legacy 'E:\TALHA\BUDGET APP DATA\Monthly Expense Sheet.xlsx' --out 'C:\Users\DELL\Documents\Codex\2026-12-22\f\outputs\stage10-review-new'

The preview reads cached Excel values. Recalculate and save a separate copy in Excel if cached values are missing or stale, then generate a new bundle using that copy. Preserve the original workbooks. The importer verifies the source file hashes.

## Review

Open review.csv as UTF-8 with dates, IDs and decimal amounts preserved as text. Keep source_id and the evidence columns unchanged. Only approve rows after checking their source and the actual account used.

- Personal rows start as review. Set approve to yes for a verified row. Set it to skip and supply skip_reason only for a verified non-transaction or duplicate. Skipped movements still have to reconcile.
- Father rows start as skip. For a genuinely missing transaction, set approve to yes, enter owner_id, kind, account and duplicate_reason documenting the ownership and duplicate check. An owner other than the personal workbook owner cannot be fully reconciled with these files and blocks application.
- Legacy rows cannot be imported. Do not import the same expense from multiple sheets.
- kind must follow the existing transaction rules. Income requires income_kind salary, gift or prize. Nani-side expenses decrease the physical account and increase the Nani memo balance; receipts from Nani increase the physical account and decrease the Nani memo balance. These do not count as personal spending. Ami and Father movements use their own settlement balances. The Ami month-end adjustment uses the signed balance and the last day of the month.
- account and target use wallet, bank, home, trade for physical accounts. A transfer needs a target. For a genuine split, enter a JSON array in parts_json, such as [{"kind":"personal_expense","amount":"600.00","account":"wallet"},{"kind":"father_expense","amount":"400.00","account":"wallet"}]. Parts must sum to the source amount and match the recorded account changes.
- If correcting a date, document the reason in skip_reason. Never invent an account, amount, owner or balancing entry to force reconciliation.

Set verified opening balances in Accounts before importing. They must represent the balances at the start of the selected period, with the account opening dates no later than their transactions. Do not duplicate transactions already entered manually. The default mapping expects account names Wallet, Bank, Home, Trade, Father, Ami and Nani. For different names, pass --map with a JSON file such as {"12":{"wallet":"Cash wallet","bank":"Bank account"}}. Replace 12 with the actual user ID and include each relevant account name. Source and ledger account kinds must agree.

## Plan and apply

Replace TALHA_USER_ID with the actual editor user ID. Start with one month. The example is a preview only.

    $bundle = 'C:\Users\DELL\Documents\Codex\2026-12-22\f\outputs\stage10-review'
    node scripts/import-excel.cjs --bundle $bundle --owner TALHA_USER_ID --from 2026-03 --to 2026-03

The command stops for unresolved personal rows, unlabelled changes, opening/closing carry differences and mismatched posting evidence. Review the summary in preview.json for the affected sheets. Resolve discrepancies against the original records. If the source needs correction, use a separate corrected workbook and regenerate the bundle. Some historical months may remain blocked until the underlying records can be verified.

After a successful offline plan and database backup, use the same command with --apply --env-local to write to the configured database. Add --map 'path-to-map.json' to both commands if needed. Application uses a single database transaction, checks closed periods, recalculates Ami settlements, and compares stored postings and monthly balances with Excel. Any mismatch rolls back. Previously imported source rows are skipped when their reviewed values are unchanged. A changed source version requires manual reconciliation.

The optional --allow-partial flag is for offline exploration only. It cannot bypass checks when applying. Do not close months until reconciliation succeeds.

## Checks

    node --test tests/stage10-import.test.cjs

Live PostgreSQL import and reconciliation require a test database and verified opening balances. No live import was run during development.
