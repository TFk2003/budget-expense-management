BEGIN;
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS budget_event_revisions (
  event_id INTEGER NOT NULL REFERENCES budget_events(id),
  revision INTEGER NOT NULL,
  action TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, revision)
);
DROP INDEX IF EXISTS budget_events_ami_month_end;
CREATE UNIQUE INDEX budget_events_ami_month_end ON budget_events (owner_user_id, effective_date)
  WHERE kind = 'ami_settlement' AND voided_at IS NULL;
COMMIT;
