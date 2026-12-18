/**
 * Electron Main Process Blueprint for Windows 10 & Windows 11 Distribution
 *
 * Security & Isolation Architecture:
 * 1. Registry DB: path.join(app.getPath('userData'), 'registry.sqlite')
 * 2. Per-Shop DB: resolveIsolatedShopDbPath(path.join(app.getPath('userData'), 'shops'), shopId)
 * 3. Only ONE shop SQLite connection is open in the main process at any time.
 *    Switching or locking closes the active `better-sqlite3` handle immediately.
 * 4. All SQL queries use prepared statements with bound parameters (zero SQL interpolation).
 * 5. BrowserWindow runs with contextIsolation: true, nodeIntegration: false, sandbox: true.
 * 6. External links are restricted strictly to https://wa.me/ allowlist via shell.openExternal.
 * 7. Auto-update & cloud telemetry remain 100% disabled.
 */

export const ELECTRON_WINDOW_CONFIG = {
  title: 'দোকান হিসাব — Dokan Hisab',
  width: 1360,
  height: 860,
  minWidth: 1024,
  minHeight: 680,
  backgroundColor: '#FFFFFF',
  webPreferences: {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
  },
} as const;

export const ELECTRON_STORAGE_LAYOUT = {
  registryFilename: 'registry.sqlite',
  isolatedShopsDirname: 'shops',
  backupsDirname: 'backups',
} as const;

/** Strict URL allowlist for opening WhatsApp externally from Electron */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'wa.me';
  } catch {
    return false;
  }
}
