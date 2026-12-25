# Legacy feature cleanup

The active budget screens are under /accounts and /family-dashboard. Old /dashboard and /father-view bookmarks redirect to the corresponding new screens. Legacy wallet, transaction, sharing, and report endpoints have been removed.

Existing database tables and Excel files were left intact. Removing the old screens does not migrate their records. Stage 10 still requires review and reconciliation before historical records can be imported.

To save a read-only copy of one user's legacy database records, run from the app directory with a new output filename.

    node scripts/export-legacy.cjs --owner USER_ID --out legacy-user.json --env-local

Replace USER_ID with the numeric user ID. The command refuses to overwrite an existing file. The export contains private financial data, so store it in a private location. It does not replace a full database backup.

Categories can be added or renamed at /accounts/categories. Shared category names are displayed read-only. Existing category references are retained.
