-- =============================================================================
-- Dokan Hisab (দোকান হিসাব) — Multi-Shop Isolated SQLite Architecture
--
-- TIER 1: MASTER REGISTRY DATABASE (%APPDATA%/Dokan Hisab/registry.sqlite)
-- Holds ONLY shop registry metadata, salted PBKDF2 PIN/recovery hashes,
-- local app preferences, migration history, and signed Pro license records.
-- =============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS registry_shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  db_namespace TEXT NOT NULL UNIQUE,
  opening_cash_poisha INTEGER NOT NULL DEFAULT 0,
  opening_cash_date TEXT NOT NULL,
  receipt_footer TEXT NOT NULL DEFAULT '',
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 2,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registry_shop_auth (
  shop_id TEXT PRIMARY KEY,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_iterations INTEGER NOT NULL,
  recovery_hash TEXT NOT NULL,
  recovery_salt TEXT NOT NULL,
  recovery_iterations INTEGER NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shop_id) REFERENCES registry_shops(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS registry_settings (
  id TEXT PRIMARY KEY CHECK (id = 'app_settings'),
  device_id TEXT NOT NULL,
  active_shop_id TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'bn' CHECK (language IN ('bn', 'en')),
  use_bangla_digits INTEGER NOT NULL DEFAULT 1,
  always_show_poisha INTEGER NOT NULL DEFAULT 0,
  default_whatsapp_template TEXT NOT NULL DEFAULT 'polite',
  last_backup_at TEXT
);

CREATE TABLE IF NOT EXISTS registry_licenses (
  id TEXT PRIMARY KEY CHECK (id = 'active_license'),
  license_json TEXT NOT NULL,
  activated_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  local_integrity_seal TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registry_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

-- =============================================================================
-- TIER 2: ISOLATED PER-SHOP SQLITE DATABASE
-- Path: %APPDATA%/Dokan Hisab/shops/<sanitized_shop_id>.sqlite
--
-- HARD ISOLATION GUARANTEE:
-- Each shop has its OWN separate SQLite database file on disk.
-- Only the unlocked shop's file handle is open during a session.
-- All monetary values are stored strictly as INTEGER poisha (100 poisha = 1 BDT).
-- =============================================================================

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  opening_baki_poisha INTEGER NOT NULL DEFAULT 0,
  opening_baki_date TEXT NOT NULL,
  credit_limit_poisha INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  voucher_no TEXT NOT NULL,
  date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  type TEXT NOT NULL CHECK (
    type IN (
      'opening_cash',
      'opening_baki',
      'daily_sale',
      'manual_baki',
      'baki_collection',
      'expense',
      'reversal'
    )
  ),
  customer_id TEXT,
  customer_name_snapshot TEXT,
  total_poisha INTEGER NOT NULL,
  cash_delta_poisha INTEGER NOT NULL,
  baki_delta_poisha INTEGER NOT NULL,
  payment_method TEXT CHECK (payment_method IN ('cash', 'bkash', 'nagad', 'rocket', 'bank')),
  expense_category TEXT,
  due_date TEXT,
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_by_entry_id TEXT,
  reversed_entry_id TEXT,
  reversed_original_type TEXT,
  reversal_reason TEXT,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_ledger_date ON ledger_entries(date);
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON ledger_entries(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_idempotency
  ON ledger_entries(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Prevent silent deletion of financial ledger entries at SQLite engine level
CREATE TRIGGER IF NOT EXISTS prevent_ledger_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'Financial ledger entries cannot be silently deleted. Create a reversal entry instead.');
END;

CREATE TABLE IF NOT EXISTS whatsapp_reminder_logs (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  due_poisha_at_time INTEGER NOT NULL,
  template_id TEXT NOT NULL,
  message_text TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('copied', 'opened_whatsapp')),
  created_at TEXT NOT NULL
);

-- Pro-ready local employee table strictly isolated inside each shop's SQLite file
CREATE TABLE IF NOT EXISTS local_employees (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('manager', 'cashier')),
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_iterations INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shop_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
