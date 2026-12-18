/**
 * Electron SQLite Migration Strategy & Safe Path Confinement
 *
 * Ensures:
 * 1. Per-shop SQLite files are strictly confined to `<userData>/shops/<shopId>.sqlite`
 *    using normalized path resolution + trailing separator boundary verification.
 * 2. Forward-only transactional schema migrations run automatically on startup
 *    without risking data loss on existing shopkeeper installations.
 */

import path from 'node:path';

export interface SqliteMigrationStep {
  version: number;
  name: string;
  statements: readonly string[];
}

/**
 * Safely resolve an isolated per-shop SQLite database path inside `<userData>/shops`.
 * Blocks path traversal (`../`, drive letters, null bytes, or invalid characters).
 */
export function resolveIsolatedShopDbPath(shopsBaseDir: string, shopId: string): string {
  const sanitized = shopId.trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(sanitized)) {
    throw new Error('INVALID_SHOP_ID');
  }
  const normalizedBase = path.resolve(shopsBaseDir);
  const resolved = path.resolve(normalizedBase, `${sanitized}.sqlite`);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('PATH_CONFINEMENT_VIOLATION');
  }
  return resolved;
}

export const REGISTRY_SQLITE_MIGRATIONS: readonly SqliteMigrationStep[] = [
  {
    version: 1,
    name: 'v1_initial_registry_tables',
    statements: [
      `CREATE TABLE IF NOT EXISTS registry_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: 'v2_multishop_auth_and_signed_licensing',
    statements: [
      `CREATE TABLE IF NOT EXISTS registry_licenses (
        id TEXT PRIMARY KEY CHECK (id = 'active_license'),
        license_json TEXT NOT NULL,
        activated_at TEXT NOT NULL,
        last_verified_at TEXT NOT NULL,
        local_integrity_seal TEXT NOT NULL
      );`,
    ],
  },
];

export const SHOP_SQLITE_MIGRATIONS: readonly SqliteMigrationStep[] = [
  {
    version: 1,
    name: 'v1_core_poisha_ledger',
    statements: [
      `CREATE TABLE IF NOT EXISTS shop_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 2,
    name: 'v2_pro_local_employees_table',
    statements: [
      `CREATE TABLE IF NOT EXISTS local_employees (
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
      );`,
    ],
  },
];
