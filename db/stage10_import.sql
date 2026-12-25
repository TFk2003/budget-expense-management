BEGIN;
CREATE TABLE IF NOT EXISTS budget_import_rows (
  id SERIAL PRIMARY KEY,
  owner_user_id INTEGER NOT NULL REFERENCES users(id),
  source_file TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  source_sheet TEXT NOT NULL,
  source_row INTEGER NOT NULL,
  payload JSONB NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, source_sha256, source_sheet, source_row)
);
CREATE TABLE IF NOT EXISTS budget_import_events (
  import_row_id INTEGER NOT NULL REFERENCES budget_import_rows(id),
  event_id INTEGER NOT NULL UNIQUE REFERENCES budget_events(id),
  PRIMARY KEY (import_row_id, event_id)
);
COMMIT;
