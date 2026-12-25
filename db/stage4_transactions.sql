BEGIN;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS user_id INTEGER;
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS amount NUMERIC(18,2);
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES categories(id);
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS income_kind TEXT;
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS request_key UUID;
ALTER TABLE budget_events ADD COLUMN IF NOT EXISTS request_data JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS budget_events_request_key
  ON budget_events (owner_user_id, request_key) WHERE request_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS budget_events_ami_month_end
  ON budget_events (owner_user_id, effective_date) WHERE kind = 'ami_settlement';
CREATE INDEX IF NOT EXISTS budget_events_owner_date
  ON budget_events (owner_user_id, effective_date, id);
COMMIT;
