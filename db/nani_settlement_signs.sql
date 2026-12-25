BEGIN;

CREATE TABLE IF NOT EXISTS budget_app_migrations (
  migration_key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
DECLARE
  migration_rows INTEGER;
  corrected_rows INTEGER;
BEGIN
  INSERT INTO budget_app_migrations (migration_key)
  VALUES ('nani-settlement-signs-v1')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS migration_rows = ROW_COUNT;

  IF migration_rows = 1 THEN
    UPDATE budget_account_entries AS entry
    SET change_amount = -entry.change_amount
    FROM budget_events AS event
    JOIN budget_accounts AS account
      ON account.owner_user_id = event.owner_user_id
     AND account.kind = 'nani'
    WHERE entry.event_id = event.id
      AND entry.account_id = account.id
      AND event.voided_at IS NULL
      AND (
        (event.kind = 'nani_expense' AND entry.change_amount < 0)
        OR (event.kind = 'nani_received' AND entry.change_amount > 0)
      );
    GET DIAGNOSTICS corrected_rows = ROW_COUNT;
    RAISE NOTICE 'Corrected % active Nani settlement postings.', corrected_rows;
  ELSE
    RAISE NOTICE 'Nani settlement sign migration already applied; no entries changed.';
  END IF;
END
$$;

COMMIT;
