-- Budget App PostgreSQL schema
-- Safe to run against a new database; existing tables are preserved.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'editor'
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  is_shared_with_father BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS wallets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  month TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(15, 2) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
  wallet_id INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
  target_wallet_id INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS balance_sheet_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  month TEXT NOT NULL,
  date DATE NOT NULL,
  expense_type TEXT,
  expenses_nature TEXT,
  incoming NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  outgoing NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00
);

CREATE TABLE IF NOT EXISTS opening_balances (
  month TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opening_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (month, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS wallets_user_name_month_unique
  ON wallets (user_id, name, month);

CREATE INDEX IF NOT EXISTS wallets_user_month_index
  ON wallets (user_id, month);

CREATE INDEX IF NOT EXISTS transactions_user_date_index
  ON transactions (user_id, date, id);

CREATE INDEX IF NOT EXISTS transactions_wallet_index
  ON transactions (wallet_id);

CREATE INDEX IF NOT EXISTS balance_sheet_entries_user_date_index
  ON balance_sheet_entries (user_id, date, id);
