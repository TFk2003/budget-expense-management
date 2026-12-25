BEGIN;
CREATE TABLE IF NOT EXISTS budget_month_closures (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  month_start DATE NOT NULL CHECK (EXTRACT(DAY FROM month_start) = 1),
  snapshot JSONB NOT NULL,
  actual_balances JSONB NOT NULL DEFAULT '{}'::jsonb,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reopened_at TIMESTAMPTZ,
  reopen_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS budget_month_closures_active
  ON budget_month_closures (owner_user_id, month_start) WHERE reopened_at IS NULL;
COMMIT;
