BEGIN;

CREATE TABLE IF NOT EXISTS budget_accounts (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'bank', 'father', 'ami', 'nani', 'home', 'trade', 'other')),
  include_in_total BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS budget_accounts_owner_name
  ON budget_accounts (owner_user_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS budget_accounts_owner_settlement_kind ON budget_accounts (owner_user_id, kind) WHERE kind IN ('father', 'ami', 'nani');

CREATE TABLE IF NOT EXISTS budget_events (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS budget_account_entries (
  event_id INTEGER NOT NULL REFERENCES budget_events(id),
  account_id INTEGER NOT NULL REFERENCES budget_accounts(id),
  change_amount NUMERIC(18,2) NOT NULL,
  PRIMARY KEY (event_id, account_id)
);
CREATE INDEX IF NOT EXISTS budget_account_entries_account
  ON budget_account_entries (account_id);
COMMIT;
