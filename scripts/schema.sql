PRAGMA busy_timeout = 5000;
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS workbooks (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  source TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sheets (
  gid INTEGER PRIMARY KEY,
  workbook_id INTEGER NOT NULL REFERENCES workbooks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  merged_ranges TEXT NOT NULL CHECK (json_valid(merged_ranges))
) STRICT;
CREATE TABLE IF NOT EXISTS cells (
  sheet_gid INTEGER NOT NULL REFERENCES sheets(gid) ON DELETE CASCADE,
  address TEXT NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (sheet_gid, address)
) STRICT;

CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL,
  date TEXT NOT NULL CHECK (substr(date, 1, 7) = month),
  type TEXT NOT NULL CHECK (type IN ('income', 'bills', 'expenses', 'debt', 'savings')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  notes TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents != 0)
) STRICT;
CREATE INDEX IF NOT EXISTS records_month_date ON records (month, date DESC);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions (expires_at);

CREATE TABLE IF NOT EXISTS auth_attempts (
  client TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS auth_attempts_expiry ON auth_attempts (expires_at);

CREATE TABLE IF NOT EXISTS record_recurrence (
  month TEXT NOT NULL,
  record_id TEXT NOT NULL,
  each_month INTEGER NOT NULL CHECK (each_month IN (0, 1)),
  PRIMARY KEY (month, record_id)
) STRICT;

CREATE TABLE IF NOT EXISTS month_budget_lines (
  month TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'bills', 'expenses', 'debt', 'savings')),
  label TEXT NOT NULL,
  label_key TEXT NOT NULL,
  planned INTEGER,
  PRIMARY KEY (month, type, label_key)
) STRICT;

CREATE TABLE IF NOT EXISTS editable_months (
  month TEXT PRIMARY KEY,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot))
) STRICT;
