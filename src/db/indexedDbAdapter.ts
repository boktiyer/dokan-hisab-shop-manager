import type {
  AppSettings,
  Customer,
  LedgerEntry,
  SchemaMigrationRecord,
  ShopAuthRecord,
  ShopBackupPayload,
  ShopProfile,
  WhatsAppReminderLog,
} from '../types/accounting';
import type { LicenseVerificationStatus, StoredLicenseRecord } from '../licensing/licenseTypes';
import {
  computeLocalLicenseSeal,
  parseLicenseInput,
  verifySignedLicenseFile,
  verifyStoredLicenseRecord,
} from '../licensing/licenseService';
import {
  generateOfflineRecoveryCode,
  generateRandomHex,
  hashSecret,
  normalizeRecoveryCode,
  sha256Hex,
  verifySecret,
} from '../security/crypto';
import { assertIntegerPoisha } from '../utils/money';
import type {
  AddWhatsAppLogInput,
  CreateCustomerInput,
  DatabaseDiagnostics,
  ILocalDatabaseService,
  RecordBakiCollectionInput,
  RecordExpenseInput,
  RecordManualBakiInput,
  RecordSaleInput,
  RegisterShopAccountInput,
  RegisterShopAccountResult,
  ReverseEntryInput,
  UpdateCustomerPatch,
  UpdateShopPatch,
  VerifyPinResult,
} from './databaseService';
import { buildDemoSandboxContent } from './seedData';

const REGISTRY_DB_NAME = 'DokanHisab_Registry';
const REGISTRY_DB_VERSION = 2;
const SHOP_DB_VERSION = 2;
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;

const REG_STORES = {
  SHOPS: 'shops',
  SHOP_AUTH: 'shop_auth',
  SETTINGS: 'settings',
  LICENSES: 'licenses',
  MIGRATIONS: 'migrations',
} as const;

const SHOP_STORES = {
  CUSTOMERS: 'customers',
  LEDGER: 'ledger_entries',
  WHATSAPP_LOGS: 'whatsapp_logs',
  EMPLOYEES: 'employees',
  META: 'meta',
} as const;

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function shopDbNameForId(shopId: string): string {
  // Strictly sanitize shopId so each shop maps to a unique, isolated database namespace
  const safe = shopId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safe) throw new Error('INVALID_SHOP_ID');
  return `DokanHisab_Shop_${safe}`;
}

function validatePinStrength(pin: string): void {
  const clean = pin.trim();
  if (clean.length < 4 || clean.length > 32) {
    throw new Error('INVALID_PIN_LENGTH');
  }
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/**
 * Commercial Multi-Shop Isolated IndexedDB Adapter.
 *
 * Security & Isolation Architecture:
 * 1. Master Registry DB (`DokanHisab_Registry`) stores ONLY shop metadata, salted PBKDF2-SHA256
 *    PIN/recovery hashes, app preferences, migration history, and signed license records.
 * 2. Every shop gets its OWN dedicated IndexedDB database (`DokanHisab_Shop_<shopId>`).
 * 3. Only ONE shop can be unlocked in memory at a time (`unlockedShopId`). Every financial read
 *    or write verifies `shopId === this.unlockedShopId` and queries ONLY that shop's isolated DB.
 * 4. Closing/switching shops immediately closes the previous shop's IDBDatabase handle.
 * 5. Never uses localStorage for financial data, sessions, or credentials.
 */
export class IsolatedIndexedDbAdapter implements ILocalDatabaseService {
  readonly engine = 'indexeddb-isolated' as const;

  private registryDbPromise: Promise<IDBDatabase> | null = null;
  private unlockedShopId: string | null = null;
  private activeShopDb: IDBDatabase | null = null;

  private openRegistryDb(): Promise<IDBDatabase> {
    if (this.registryDbPromise) return this.registryDbPromise;
    this.registryDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(REGISTRY_DB_NAME, REGISTRY_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(REG_STORES.SHOPS)) {
          db.createObjectStore(REG_STORES.SHOPS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(REG_STORES.SHOP_AUTH)) {
          db.createObjectStore(REG_STORES.SHOP_AUTH, { keyPath: 'shopId' });
        }
        if (!db.objectStoreNames.contains(REG_STORES.SETTINGS)) {
          db.createObjectStore(REG_STORES.SETTINGS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(REG_STORES.LICENSES)) {
          db.createObjectStore(REG_STORES.LICENSES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(REG_STORES.MIGRATIONS)) {
          db.createObjectStore(REG_STORES.MIGRATIONS, { keyPath: 'version' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open registry DB'));
    });
    return this.registryDbPromise;
  }

  private openIsolatedShopDb(shopId: string): Promise<IDBDatabase> {
    const dbName = shopDbNameForId(shopId);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, SHOP_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SHOP_STORES.CUSTOMERS)) {
          db.createObjectStore(SHOP_STORES.CUSTOMERS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(SHOP_STORES.LEDGER)) {
          const ls = db.createObjectStore(SHOP_STORES.LEDGER, { keyPath: 'id' });
          ls.createIndex('by_customer', 'customerId', { unique: false });
          ls.createIndex('by_idempotency', 'idempotencyKey', { unique: true });
        }
        if (!db.objectStoreNames.contains(SHOP_STORES.WHATSAPP_LOGS)) {
          db.createObjectStore(SHOP_STORES.WHATSAPP_LOGS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(SHOP_STORES.EMPLOYEES)) {
          db.createObjectStore(SHOP_STORES.EMPLOYEES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(SHOP_STORES.META)) {
          db.createObjectStore(SHOP_STORES.META, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open isolated shop DB'));
    });
  }

  /** Strict runtime guard enforcing single-shop boundary isolation */
  private async requireUnlockedShopDb(shopId: string): Promise<IDBDatabase> {
    if (!this.unlockedShopId || this.unlockedShopId !== shopId) {
      throw new Error('SHOP_SESSION_LOCKED');
    }
    if (!this.activeShopDb) {
      this.activeShopDb = await this.openIsolatedShopDb(shopId);
    }
    return this.activeShopDb;
  }

  async initialize(): Promise<void> {
    const regDb = await this.openRegistryDb();

    // Ensure settings record with persistent local deviceId exists
    const readTx = regDb.transaction([REG_STORES.SETTINGS, REG_STORES.MIGRATIONS], 'readonly');
    const existingSettings = await reqToPromise<AppSettings | undefined>(
      readTx.objectStore(REG_STORES.SETTINGS).get('app_settings')
    );
    const existingMigrations = await reqToPromise<SchemaMigrationRecord[]>(
      readTx.objectStore(REG_STORES.MIGRATIONS).getAll()
    );

    const appliedVersions = new Set(existingMigrations.map((m) => m.version));
    const writeTx = regDb.transaction([REG_STORES.SETTINGS, REG_STORES.MIGRATIONS], 'readwrite');

    if (!existingSettings) {
      const initialSettings: AppSettings = {
        id: 'app_settings',
        deviceId: `DH-PC-${generateRandomHex(6).toUpperCase()}`,
        activeShopId: '',
        language: 'bn',
        useBanglaDigits: true,
        alwaysShowPoisha: false,
        defaultWhatsappTemplate: 'polite',
      };
      writeTx.objectStore(REG_STORES.SETTINGS).put(initialSettings);
    }

    const now = new Date().toISOString();
    if (!appliedVersions.has(1)) {
      writeTx.objectStore(REG_STORES.MIGRATIONS).put({
        version: 1,
        name: 'v1_core_poisha_ledger_schema',
        appliedAt: now,
      });
    }
    if (!appliedVersions.has(2)) {
      writeTx.objectStore(REG_STORES.MIGRATIONS).put({
        version: 2,
        name: 'v2_isolated_multishop_auth_and_signed_licensing',
        appliedAt: now,
      });
    }
    await txDone(writeTx);
  }

  async getDiagnostics(activeShopId?: string | null): Promise<DatabaseDiagnostics> {
    const regDb = await this.openRegistryDb();
    const regTx = regDb.transaction([REG_STORES.SHOPS, REG_STORES.MIGRATIONS], 'readonly');
    const [shopsCount, migrations] = await Promise.all([
      reqToPromise(regTx.objectStore(REG_STORES.SHOPS).count()),
      reqToPromise<SchemaMigrationRecord[]>(regTx.objectStore(REG_STORES.MIGRATIONS).getAll()),
    ]);

    let customersCount = 0;
    let ledgerEntriesCount = 0;
    let whatsappLogsCount = 0;
    let activeShopNamespace: string | null = null;

    if (activeShopId && this.unlockedShopId === activeShopId) {
      activeShopNamespace = shopDbNameForId(activeShopId);
      const shopDb = await this.requireUnlockedShopDb(activeShopId);
      const sTx = shopDb.transaction(
        [SHOP_STORES.CUSTOMERS, SHOP_STORES.LEDGER, SHOP_STORES.WHATSAPP_LOGS],
        'readonly'
      );
      [customersCount, ledgerEntriesCount, whatsappLogsCount] = await Promise.all([
        reqToPromise(sTx.objectStore(SHOP_STORES.CUSTOMERS).count()),
        reqToPromise(sTx.objectStore(SHOP_STORES.LEDGER).count()),
        reqToPromise(sTx.objectStore(SHOP_STORES.WHATSAPP_LOGS).count()),
      ]);
    }

    return {
      engine: this.engine,
      registryDatabaseName: REGISTRY_DB_NAME,
      activeShopNamespace,
      schemaVersion: SHOP_DB_VERSION,
      shopsCount,
      customersCount,
      ledgerEntriesCount,
      whatsappLogsCount,
      migrations: migrations.sort((a, b) => a.version - b.version),
    };
  }

  async getSettings(): Promise<AppSettings> {
    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.SETTINGS], 'readonly');
    const existing = await reqToPromise<AppSettings | undefined>(
      tx.objectStore(REG_STORES.SETTINGS).get('app_settings')
    );
    if (existing) return existing;
    return {
      id: 'app_settings',
      deviceId: `DH-PC-${generateRandomHex(6).toUpperCase()}`,
      activeShopId: '',
      language: 'bn',
      useBanglaDigits: true,
      alwaysShowPoisha: false,
      defaultWhatsappTemplate: 'polite',
    };
  }

  async updateSettings(patch: Partial<Omit<AppSettings, 'id' | 'deviceId'>>): Promise<AppSettings> {
    const current = await this.getSettings();
    const updated: AppSettings = {
      ...current,
      ...patch,
      id: 'app_settings',
      deviceId: current.deviceId,
    };
    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.SETTINGS], 'readwrite');
    tx.objectStore(REG_STORES.SETTINGS).put(updated);
    await txDone(tx);
    return updated;
  }

  async listShops(): Promise<ShopProfile[]> {
    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.SHOPS], 'readonly');
    const all = await reqToPromise<ShopProfile[]>(tx.objectStore(REG_STORES.SHOPS).getAll());
    return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  getUnlockedShopId(): string | null {
    return this.unlockedShopId;
  }

  async lockActiveShop(): Promise<void> {
    if (this.activeShopDb) {
      this.activeShopDb.close();
      this.activeShopDb = null;
    }
    this.unlockedShopId = null;
  }

  async registerShopAccount(input: RegisterShopAccountInput): Promise<RegisterShopAccountResult> {
    const openingCash = assertIntegerPoisha(input.openingCashPoisha, 'openingCashPoisha');
    if (openingCash < 0) throw new Error('NEGATIVE_OPENING_CASH');
    if (!input.name.trim() || !input.ownerName.trim()) {
      throw new Error('REQUIRED_SHOP_FIELDS');
    }
    validatePinStrength(input.pin);

    const shopId = makeId('shop');
    const dbNamespace = shopDbNameForId(shopId);
    const now = new Date().toISOString();

    const recoveryCode = generateOfflineRecoveryCode();
    const [pinRecord, recoveryRecord] = await Promise.all([
      hashSecret(input.pin.trim()),
      hashSecret(normalizeRecoveryCode(recoveryCode)),
    ]);

    const shop: ShopProfile = {
      id: shopId,
      name: input.name.trim(),
      ownerName: input.ownerName.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      dbNamespace,
      openingCashPoisha: openingCash,
      openingCashDate: input.openingCashDate,
      receiptFooter: input.receiptFooter?.trim() || 'ধন্যবাদ, আবার আসবেন!',
      isArchived: false,
      isDemo: false,
      hasPinProtection: true,
      schemaVersion: SHOP_DB_VERSION,
      createdAt: now,
    };

    const authRecord: ShopAuthRecord = {
      shopId,
      pinHash: pinRecord.hash,
      pinSalt: pinRecord.salt,
      pinIterations: pinRecord.iterations,
      recoveryHash: recoveryRecord.hash,
      recoverySalt: recoveryRecord.salt,
      recoveryIterations: recoveryRecord.iterations,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    };

    // 1. Save shop profile & hashed credentials in Registry DB
    const regDb = await this.openRegistryDb();
    const regTx = regDb.transaction([REG_STORES.SHOPS, REG_STORES.SHOP_AUTH], 'readwrite');
    regTx.objectStore(REG_STORES.SHOPS).put(shop);
    regTx.objectStore(REG_STORES.SHOP_AUTH).put(authRecord);
    await txDone(regTx);

    // 2. Provision the brand-new isolated per-shop DB & post opening cash entry
    await this.lockActiveShop();
    const shopDb = await this.openIsolatedShopDb(shopId);
    const sTx = shopDb.transaction([SHOP_STORES.LEDGER, SHOP_STORES.META], 'readwrite');
    sTx.objectStore(SHOP_STORES.META).put({
      key: 'shop_info',
      shopId,
      schemaVersion: SHOP_DB_VERSION,
      createdAt: now,
    });

    if (openingCash > 0) {
      const opEntry: LedgerEntry = {
        id: makeId('led'),
        shopId,
        voucherNo: 'OP-0001',
        date: input.openingCashDate,
        createdAt: now,
        type: 'opening_cash',
        totalPoisha: openingCash,
        cashDeltaPoisha: openingCash,
        bakiDeltaPoisha: 0,
        note: 'দোকানের প্রারম্ভিক নগদ ব্যালেন্স / Shop Opening Cash',
        status: 'posted',
      };
      sTx.objectStore(SHOP_STORES.LEDGER).put(opEntry);
    }
    await txDone(sTx);

    this.unlockedShopId = shopId;
    this.activeShopDb = shopDb;
    await this.updateSettings({ activeShopId: shopId });

    return { shop, recoveryCode };
  }

  async createDemoSandboxShop(pin: string): Promise<RegisterShopAccountResult> {
    validatePinStrength(pin);
    const shopId = makeId('demo');
    const content = buildDemoSandboxContent(shopId);
    const dbNamespace = shopDbNameForId(shopId);
    const now = new Date().toISOString();

    const recoveryCode = generateOfflineRecoveryCode();
    const [pinRecord, recoveryRecord] = await Promise.all([
      hashSecret(pin.trim()),
      hashSecret(normalizeRecoveryCode(recoveryCode)),
    ]);

    const shop: ShopProfile = {
      id: shopId,
      name: content.shopName,
      ownerName: content.ownerName,
      phone: content.phone,
      address: content.address,
      dbNamespace,
      openingCashPoisha: content.openingCashPoisha,
      openingCashDate: content.openingCashDate,
      receiptFooter: content.receiptFooter,
      isArchived: false,
      isDemo: true,
      hasPinProtection: true,
      schemaVersion: SHOP_DB_VERSION,
      createdAt: now,
    };

    const authRecord: ShopAuthRecord = {
      shopId,
      pinHash: pinRecord.hash,
      pinSalt: pinRecord.salt,
      pinIterations: pinRecord.iterations,
      recoveryHash: recoveryRecord.hash,
      recoverySalt: recoveryRecord.salt,
      recoveryIterations: recoveryRecord.iterations,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    };

    const regDb = await this.openRegistryDb();
    const regTx = regDb.transaction([REG_STORES.SHOPS, REG_STORES.SHOP_AUTH], 'readwrite');
    regTx.objectStore(REG_STORES.SHOPS).put(shop);
    regTx.objectStore(REG_STORES.SHOP_AUTH).put(authRecord);
    await txDone(regTx);

    await this.lockActiveShop();
    const shopDb = await this.openIsolatedShopDb(shopId);
    const sTx = shopDb.transaction(
      [SHOP_STORES.CUSTOMERS, SHOP_STORES.LEDGER, SHOP_STORES.WHATSAPP_LOGS, SHOP_STORES.META],
      'readwrite'
    );
    sTx.objectStore(SHOP_STORES.META).put({
      key: 'shop_info',
      shopId,
      schemaVersion: SHOP_DB_VERSION,
      isDemo: true,
      createdAt: now,
    });
    for (const c of content.customers) sTx.objectStore(SHOP_STORES.CUSTOMERS).put(c);
    for (const e of content.ledgerEntries) sTx.objectStore(SHOP_STORES.LEDGER).put(e);
    for (const w of content.whatsappLogs) sTx.objectStore(SHOP_STORES.WHATSAPP_LOGS).put(w);
    await txDone(sTx);

    this.unlockedShopId = shopId;
    this.activeShopDb = shopDb;
    await this.updateSettings({ activeShopId: shopId });

    return { shop, recoveryCode };
  }

  async verifyShopPin(shopId: string, pin: string): Promise<VerifyPinResult> {
    const regDb = await this.openRegistryDb();
    const readTx = regDb.transaction([REG_STORES.SHOPS, REG_STORES.SHOP_AUTH], 'readonly');
    const [shop, auth] = await Promise.all([
      reqToPromise<ShopProfile | undefined>(readTx.objectStore(REG_STORES.SHOPS).get(shopId)),
      reqToPromise<ShopAuthRecord | undefined>(readTx.objectStore(REG_STORES.SHOP_AUTH).get(shopId)),
    ]);

    if (!shop || !auth) return { ok: false, error: 'SHOP_NOT_FOUND' };

    if (auth.lockedUntil) {
      const unlockMs = new Date(auth.lockedUntil).getTime();
      if (Date.now() < unlockMs) {
        return { ok: false, error: 'LOCKED_OUT', lockedUntil: auth.lockedUntil };
      }
    }

    const valid = await verifySecret(pin.trim(), {
      hash: auth.pinHash,
      salt: auth.pinSalt,
      iterations: auth.pinIterations,
    });

    const writeTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readwrite');
    if (!valid) {
      const nextFails = auth.failedAttempts + 1;
      const lockedUntil =
        nextFails >= MAX_PIN_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS).toISOString() : null;
      writeTx.objectStore(REG_STORES.SHOP_AUTH).put({
        ...auth,
        failedAttempts: lockedUntil ? 0 : nextFails,
        lockedUntil,
        updatedAt: new Date().toISOString(),
      });
      await txDone(writeTx);
      if (lockedUntil) {
        return { ok: false, error: 'LOCKED_OUT', lockedUntil };
      }
      return {
        ok: false,
        error: 'INVALID_PIN',
        remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - nextFails),
      };
    }

    // Reset failed counters on success
    writeTx.objectStore(REG_STORES.SHOP_AUTH).put({
      ...auth,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });
    await txDone(writeTx);

    // Close any previously open shop DB and open ONLY this shop's isolated DB
    await this.lockActiveShop();
    this.activeShopDb = await this.openIsolatedShopDb(shopId);
    this.unlockedShopId = shopId;
    await this.updateSettings({ activeShopId: shopId });

    return { ok: true };
  }

  async recoverShopPinWithCode(
    shopId: string,
    recoveryCode: string,
    newPin: string
  ): Promise<{ newRecoveryCode: string }> {
    validatePinStrength(newPin);
    const regDb = await this.openRegistryDb();
    const readTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readonly');
    const auth = await reqToPromise<ShopAuthRecord | undefined>(
      readTx.objectStore(REG_STORES.SHOP_AUTH).get(shopId)
    );
    if (!auth) throw new Error('SHOP_NOT_FOUND');

    const normalized = normalizeRecoveryCode(recoveryCode);
    const valid = await verifySecret(normalized, {
      hash: auth.recoveryHash,
      salt: auth.recoverySalt,
      iterations: auth.recoveryIterations,
    });
    if (!valid) throw new Error('INVALID_RECOVERY_CODE');

    // Rotate to a new single-use offline recovery code + new salted PIN hash
    const newRecoveryCode = generateOfflineRecoveryCode();
    const [newPinRecord, newRecoveryRecord] = await Promise.all([
      hashSecret(newPin.trim()),
      hashSecret(normalizeRecoveryCode(newRecoveryCode)),
    ]);

    const writeTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readwrite');
    writeTx.objectStore(REG_STORES.SHOP_AUTH).put({
      ...auth,
      pinHash: newPinRecord.hash,
      pinSalt: newPinRecord.salt,
      pinIterations: newPinRecord.iterations,
      recoveryHash: newRecoveryRecord.hash,
      recoverySalt: newRecoveryRecord.salt,
      recoveryIterations: newRecoveryRecord.iterations,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });
    await txDone(writeTx);

    return { newRecoveryCode };
  }

  async changeShopPin(shopId: string, currentPin: string, newPin: string): Promise<void> {
    if (this.unlockedShopId !== shopId) throw new Error('SHOP_SESSION_LOCKED');
    validatePinStrength(newPin);

    const regDb = await this.openRegistryDb();
    const readTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readonly');
    const auth = await reqToPromise<ShopAuthRecord | undefined>(
      readTx.objectStore(REG_STORES.SHOP_AUTH).get(shopId)
    );
    if (!auth) throw new Error('SHOP_NOT_FOUND');

    const valid = await verifySecret(currentPin.trim(), {
      hash: auth.pinHash,
      salt: auth.pinSalt,
      iterations: auth.pinIterations,
    });
    if (!valid) throw new Error('INVALID_PIN');

    const newPinRecord = await hashSecret(newPin.trim());
    const writeTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readwrite');
    writeTx.objectStore(REG_STORES.SHOP_AUTH).put({
      ...auth,
      pinHash: newPinRecord.hash,
      pinSalt: newPinRecord.salt,
      pinIterations: newPinRecord.iterations,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });
    await txDone(writeTx);
  }

  async regenerateRecoveryCode(
    shopId: string,
    currentPin: string
  ): Promise<{ newRecoveryCode: string }> {
    if (this.unlockedShopId !== shopId) throw new Error('SHOP_SESSION_LOCKED');

    const regDb = await this.openRegistryDb();
    const readTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readonly');
    const auth = await reqToPromise<ShopAuthRecord | undefined>(
      readTx.objectStore(REG_STORES.SHOP_AUTH).get(shopId)
    );
    if (!auth) throw new Error('SHOP_NOT_FOUND');

    const valid = await verifySecret(currentPin.trim(), {
      hash: auth.pinHash,
      salt: auth.pinSalt,
      iterations: auth.pinIterations,
    });
    if (!valid) throw new Error('INVALID_PIN');

    const newRecoveryCode = generateOfflineRecoveryCode();
    const newRecRecord = await hashSecret(normalizeRecoveryCode(newRecoveryCode));

    const writeTx = regDb.transaction([REG_STORES.SHOP_AUTH], 'readwrite');
    writeTx.objectStore(REG_STORES.SHOP_AUTH).put({
      ...auth,
      recoveryHash: newRecRecord.hash,
      recoverySalt: newRecRecord.salt,
      recoveryIterations: newRecRecord.iterations,
      updatedAt: new Date().toISOString(),
    });
    await txDone(writeTx);

    return { newRecoveryCode };
  }

  async updateShop(shopId: string, patch: UpdateShopPatch): Promise<ShopProfile> {
    if (this.unlockedShopId !== shopId && patch.isArchived === undefined) {
      throw new Error('SHOP_SESSION_LOCKED');
    }
    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.SHOPS], 'readwrite');
    const store = tx.objectStore(REG_STORES.SHOPS);
    const existing = await reqToPromise<ShopProfile | undefined>(store.get(shopId));
    if (!existing) throw new Error('SHOP_NOT_FOUND');

    const updated: ShopProfile = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      ownerName: patch.ownerName !== undefined ? patch.ownerName.trim() : existing.ownerName,
      phone: patch.phone !== undefined ? patch.phone.trim() : existing.phone,
      address: patch.address !== undefined ? patch.address.trim() : existing.address,
      receiptFooter:
        patch.receiptFooter !== undefined ? patch.receiptFooter.trim() : existing.receiptFooter,
    };
    store.put(updated);
    await txDone(tx);
    return updated;
  }

  // ==================== Commercial Free-to-Pro Signed Licensing ====================

  async getLicenseStatus(): Promise<LicenseVerificationStatus> {
    const [settings, regDb] = await Promise.all([this.getSettings(), this.openRegistryDb()]);
    const tx = regDb.transaction([REG_STORES.LICENSES], 'readonly');
    const record = await reqToPromise<StoredLicenseRecord | undefined>(
      tx.objectStore(REG_STORES.LICENSES).get('active_license')
    );
    const status = await verifyStoredLicenseRecord(record ?? null, settings.deviceId);

    // Update lastVerifiedAt watermark when valid to guard against clock rollback
    if (record && status.isValid && status.plan === 'pro') {
      const wTx = regDb.transaction([REG_STORES.LICENSES], 'readwrite');
      wTx.objectStore(REG_STORES.LICENSES).put({
        ...record,
        lastVerifiedAt: new Date().toISOString(),
      });
      await txDone(wTx);
    }
    return status;
  }

  async activateLicense(rawLicenseInput: string): Promise<LicenseVerificationStatus> {
    const parsed = parseLicenseInput(rawLicenseInput);
    if (!parsed) {
      throw new Error('INVALID_LICENSE_FORMAT');
    }

    const settings = await this.getSettings();
    const verification = await verifySignedLicenseFile(parsed, settings.deviceId);
    if (!verification.isValid || verification.plan !== 'pro') {
      throw new Error(verification.reason ?? 'INVALID_SIGNATURE');
    }

    const now = new Date().toISOString();
    const localIntegritySeal = await computeLocalLicenseSeal(settings.deviceId, parsed, now);
    const record: StoredLicenseRecord = {
      id: 'active_license',
      licenseFile: parsed,
      activatedAt: now,
      lastVerifiedAt: now,
      localIntegritySeal,
    };

    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.LICENSES], 'readwrite');
    tx.objectStore(REG_STORES.LICENSES).put(record);
    await txDone(tx);

    return {
      ...verification,
      activatedAt: now,
    };
  }

  async removeLicense(): Promise<LicenseVerificationStatus> {
    const regDb = await this.openRegistryDb();
    const tx = regDb.transaction([REG_STORES.LICENSES], 'readwrite');
    tx.objectStore(REG_STORES.LICENSES).delete('active_license');
    await txDone(tx);
    return this.getLicenseStatus();
  }

  // ==================== Isolated Per-Shop Financial Operations ====================

  private async nextVoucherNo(
    shopId: string,
    prefix: 'OP' | 'SL' | 'BK' | 'CL' | 'EX' | 'RV'
  ): Promise<string> {
    const entries = await this.listLedger(shopId);
    const matching = entries.filter((e) => e.voucherNo.startsWith(`${prefix}-`)).length;
    return `${prefix}-${String(matching + 1).padStart(4, '0')}`;
  }

  async listCustomers(shopId: string): Promise<Customer[]> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    const tx = shopDb.transaction([SHOP_STORES.CUSTOMERS], 'readonly');
    const all = await reqToPromise<Customer[]>(tx.objectStore(SHOP_STORES.CUSTOMERS).getAll());
    return all.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  }

  async createCustomer(input: CreateCustomerInput): Promise<Customer> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const openingBaki = assertIntegerPoisha(input.openingBakiPoisha, 'openingBakiPoisha');
    if (openingBaki < 0) throw new Error('NEGATIVE_OPENING_BAKI');
    if (input.creditLimitPoisha !== undefined) {
      assertIntegerPoisha(input.creditLimitPoisha, 'creditLimitPoisha');
    }

    const now = new Date().toISOString();
    const voucherNo = openingBaki > 0 ? await this.nextVoucherNo(input.shopId, 'OP') : '';
    const customer: Customer = {
      id: makeId('cust'),
      shopId: input.shopId,
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      openingBakiPoisha: openingBaki,
      openingBakiDate: input.openingBakiDate,
      creditLimitPoisha: input.creditLimitPoisha,
      notes: input.notes?.trim() ?? '',
      isActive: true,
      createdAt: now,
    };

    const tx = shopDb.transaction([SHOP_STORES.CUSTOMERS, SHOP_STORES.LEDGER], 'readwrite');
    tx.objectStore(SHOP_STORES.CUSTOMERS).put(customer);

    if (openingBaki > 0) {
      const openingEntry: LedgerEntry = {
        id: makeId('led'),
        shopId: input.shopId,
        voucherNo,
        date: input.openingBakiDate,
        createdAt: now,
        type: 'opening_baki',
        customerId: customer.id,
        customerNameSnapshot: customer.name,
        totalPoisha: openingBaki,
        cashDeltaPoisha: 0,
        bakiDeltaPoisha: openingBaki,
        note: 'পূর্বের বকেয়া (প্রারম্ভিক বাকি) / Opening Baki Balance',
        status: 'posted',
      };
      tx.objectStore(SHOP_STORES.LEDGER).put(openingEntry);
    }

    await txDone(tx);
    return customer;
  }

  async updateCustomer(
    shopId: string,
    customerId: string,
    patch: UpdateCustomerPatch
  ): Promise<Customer> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    const tx = shopDb.transaction([SHOP_STORES.CUSTOMERS], 'readwrite');
    const store = tx.objectStore(SHOP_STORES.CUSTOMERS);
    const existing = await reqToPromise<Customer | undefined>(store.get(customerId));
    if (!existing) throw new Error('CUSTOMER_NOT_FOUND');

    if (patch.creditLimitPoisha !== undefined) {
      assertIntegerPoisha(patch.creditLimitPoisha, 'creditLimitPoisha');
    }

    const updated: Customer = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      phone: patch.phone !== undefined ? patch.phone.trim() : existing.phone,
      address: patch.address !== undefined ? patch.address.trim() : existing.address,
      notes: patch.notes !== undefined ? patch.notes.trim() : existing.notes,
    };
    store.put(updated);
    await txDone(tx);
    return updated;
  }

  async listLedger(shopId: string): Promise<LedgerEntry[]> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readonly');
    const all = await reqToPromise<LedgerEntry[]>(tx.objectStore(SHOP_STORES.LEDGER).getAll());
    return all.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }

  private async checkIdempotency(
    shopDb: IDBDatabase,
    idempotencyKey: string
  ): Promise<LedgerEntry | undefined> {
    if (!idempotencyKey) return undefined;
    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readonly');
    const idx = tx.objectStore(SHOP_STORES.LEDGER).index('by_idempotency');
    return reqToPromise<LedgerEntry | undefined>(idx.get(idempotencyKey));
  }

  async recordSale(input: RecordSaleInput): Promise<LedgerEntry> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const total = assertIntegerPoisha(input.totalPoisha, 'totalPoisha');
    const paidNow = assertIntegerPoisha(input.paidNowPoisha, 'paidNowPoisha');
    if (total <= 0) throw new Error('INVALID_AMOUNT');
    if (paidNow < 0 || paidNow > total) throw new Error('PAID_EXCEEDS_TOTAL');

    const bakiAdded = total - paidNow;
    if (bakiAdded > 0 && !input.customerId) {
      throw new Error('CUSTOMER_REQUIRED_FOR_BAKI');
    }

    const existing = await this.checkIdempotency(shopDb, input.idempotencyKey);
    if (existing) throw new Error('DUPLICATE_SUBMISSION');

    let customerName: string | undefined;
    if (input.customerId) {
      const customers = await this.listCustomers(input.shopId);
      const cust = customers.find((c) => c.id === input.customerId);
      if (!cust) throw new Error('CUSTOMER_NOT_FOUND');
      customerName = cust.name;
    }

    const voucherNo = await this.nextVoucherNo(input.shopId, 'SL');
    const entry: LedgerEntry = {
      id: makeId('led'),
      shopId: input.shopId,
      voucherNo,
      date: input.date,
      createdAt: new Date().toISOString(),
      type: 'daily_sale',
      customerId: input.customerId,
      customerNameSnapshot: customerName,
      totalPoisha: total,
      cashDeltaPoisha: paidNow,
      bakiDeltaPoisha: bakiAdded,
      paymentMethod: paidNow > 0 ? input.paymentMethod ?? 'cash' : undefined,
      note: input.note?.trim() ?? '',
      idempotencyKey: input.idempotencyKey,
      status: 'posted',
    };

    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readwrite');
    tx.objectStore(SHOP_STORES.LEDGER).put(entry);
    await txDone(tx);
    return entry;
  }

  async recordManualBaki(input: RecordManualBakiInput): Promise<LedgerEntry> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const amount = assertIntegerPoisha(input.amountPoisha, 'amountPoisha');
    if (amount <= 0) throw new Error('INVALID_AMOUNT');

    const existing = await this.checkIdempotency(shopDb, input.idempotencyKey);
    if (existing) throw new Error('DUPLICATE_SUBMISSION');

    const customers = await this.listCustomers(input.shopId);
    const cust = customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error('CUSTOMER_NOT_FOUND');

    const voucherNo = await this.nextVoucherNo(input.shopId, 'BK');
    const entry: LedgerEntry = {
      id: makeId('led'),
      shopId: input.shopId,
      voucherNo,
      date: input.date,
      createdAt: new Date().toISOString(),
      type: 'manual_baki',
      customerId: cust.id,
      customerNameSnapshot: cust.name,
      totalPoisha: amount,
      cashDeltaPoisha: 0,
      bakiDeltaPoisha: amount,
      dueDate: input.dueDate || undefined,
      note: input.note?.trim() ?? '',
      idempotencyKey: input.idempotencyKey,
      status: 'posted',
    };

    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readwrite');
    tx.objectStore(SHOP_STORES.LEDGER).put(entry);
    await txDone(tx);
    return entry;
  }

  async recordBakiCollection(input: RecordBakiCollectionInput): Promise<LedgerEntry> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const amount = assertIntegerPoisha(input.amountPoisha, 'amountPoisha');
    if (amount <= 0) throw new Error('INVALID_AMOUNT');

    const existing = await this.checkIdempotency(shopDb, input.idempotencyKey);
    if (existing) throw new Error('DUPLICATE_PAYMENT');

    const [customers, ledger] = await Promise.all([
      this.listCustomers(input.shopId),
      this.listLedger(input.shopId),
    ]);

    const cust = customers.find((c) => c.id === input.customerId);
    if (!cust) throw new Error('CUSTOMER_NOT_FOUND');

    const currentDue = ledger
      .filter((e) => e.customerId === cust.id)
      .reduce((acc, e) => acc + e.bakiDeltaPoisha, 0);

    if (currentDue <= 0) throw new Error('NO_OUTSTANDING_BAKI');
    if (amount > currentDue) throw new Error('COLLECTION_EXCEEDS_BAKI');

    if (!input.allowRecentDuplicate) {
      const twoMinAgo = Date.now() - 2 * 60 * 1000;
      const recentMatch = ledger.find(
        (e) =>
          e.type === 'baki_collection' &&
          e.status === 'posted' &&
          e.customerId === cust.id &&
          e.totalPoisha === amount &&
          e.date === input.date &&
          e.paymentMethod === input.paymentMethod &&
          new Date(e.createdAt).getTime() >= twoMinAgo
      );
      if (recentMatch) throw new Error('RECENT_DUPLICATE_PAYMENT');
    }

    const voucherNo = await this.nextVoucherNo(input.shopId, 'CL');
    const entry: LedgerEntry = {
      id: makeId('led'),
      shopId: input.shopId,
      voucherNo,
      date: input.date,
      createdAt: new Date().toISOString(),
      type: 'baki_collection',
      customerId: cust.id,
      customerNameSnapshot: cust.name,
      totalPoisha: amount,
      cashDeltaPoisha: amount,
      bakiDeltaPoisha: -amount,
      paymentMethod: input.paymentMethod,
      note: input.note?.trim() ?? '',
      idempotencyKey: input.idempotencyKey,
      status: 'posted',
    };

    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readwrite');
    tx.objectStore(SHOP_STORES.LEDGER).put(entry);
    await txDone(tx);
    return entry;
  }

  async recordExpense(input: RecordExpenseInput): Promise<LedgerEntry> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const amount = assertIntegerPoisha(input.amountPoisha, 'amountPoisha');
    if (amount <= 0) throw new Error('INVALID_AMOUNT');

    const existing = await this.checkIdempotency(shopDb, input.idempotencyKey);
    if (existing) throw new Error('DUPLICATE_SUBMISSION');

    const voucherNo = await this.nextVoucherNo(input.shopId, 'EX');
    const entry: LedgerEntry = {
      id: makeId('led'),
      shopId: input.shopId,
      voucherNo,
      date: input.date,
      createdAt: new Date().toISOString(),
      type: 'expense',
      totalPoisha: amount,
      cashDeltaPoisha: -amount,
      bakiDeltaPoisha: 0,
      paymentMethod: input.paymentMethod ?? 'cash',
      expenseCategory: input.category,
      note: input.note?.trim() ?? '',
      idempotencyKey: input.idempotencyKey,
      status: 'posted',
    };

    const tx = shopDb.transaction([SHOP_STORES.LEDGER], 'readwrite');
    tx.objectStore(SHOP_STORES.LEDGER).put(entry);
    await txDone(tx);
    return entry;
  }

  async reverseEntry(input: ReverseEntryInput): Promise<LedgerEntry> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const reason = input.reason.trim();
    if (!reason) throw new Error('REVERSAL_REASON_REQUIRED');

    const readTx = shopDb.transaction([SHOP_STORES.LEDGER], 'readonly');
    const original = await reqToPromise<LedgerEntry | undefined>(
      readTx.objectStore(SHOP_STORES.LEDGER).get(input.entryId)
    );
    if (!original || original.shopId !== input.shopId) throw new Error('ENTRY_NOT_FOUND');
    if (original.type === 'reversal') throw new Error('CANNOT_REVERSE_REVERSAL');
    if (original.status === 'reversed') throw new Error('ALREADY_REVERSED');

    const voucherNo = await this.nextVoucherNo(input.shopId, 'RV');
    const reversalId = makeId('led');
    const now = new Date().toISOString();

    const reversalEntry: LedgerEntry = {
      id: reversalId,
      shopId: original.shopId,
      voucherNo,
      date: original.date,
      createdAt: now,
      type: 'reversal',
      customerId: original.customerId,
      customerNameSnapshot: original.customerNameSnapshot,
      totalPoisha: original.totalPoisha,
      cashDeltaPoisha: -original.cashDeltaPoisha,
      bakiDeltaPoisha: -original.bakiDeltaPoisha,
      paymentMethod: original.paymentMethod,
      expenseCategory: original.expenseCategory,
      note: `সমন্বয় / Reversal of ${original.voucherNo}: ${reason}`,
      status: 'posted',
      reversedEntryId: original.id,
      reversedOriginalType: original.type,
      reversalReason: reason,
    };

    const updatedOriginal: LedgerEntry = {
      ...original,
      status: 'reversed',
      reversedByEntryId: reversalId,
      reversalReason: reason,
    };

    const writeTx = shopDb.transaction([SHOP_STORES.LEDGER], 'readwrite');
    const store = writeTx.objectStore(SHOP_STORES.LEDGER);
    store.put(updatedOriginal);
    store.put(reversalEntry);
    await txDone(writeTx);

    return reversalEntry;
  }

  async listWhatsAppLogs(shopId: string): Promise<WhatsAppReminderLog[]> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    const tx = shopDb.transaction([SHOP_STORES.WHATSAPP_LOGS], 'readonly');
    const all = await reqToPromise<WhatsAppReminderLog[]>(
      tx.objectStore(SHOP_STORES.WHATSAPP_LOGS).getAll()
    );
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addWhatsAppLog(input: AddWhatsAppLogInput): Promise<WhatsAppReminderLog> {
    const shopDb = await this.requireUnlockedShopDb(input.shopId);
    const log: WhatsAppReminderLog = {
      id: makeId('wa'),
      shopId: input.shopId,
      customerId: input.customerId,
      customerName: input.customerName,
      phone: input.phone,
      duePoishaAtTime: assertIntegerPoisha(input.duePoishaAtTime, 'duePoishaAtTime'),
      templateId: input.templateId,
      messageText: input.messageText,
      action: input.action,
      createdAt: new Date().toISOString(),
    };

    const tx = shopDb.transaction([SHOP_STORES.WHATSAPP_LOGS], 'readwrite');
    tx.objectStore(SHOP_STORES.WHATSAPP_LOGS).put(log);
    await txDone(tx);
    return log;
  }

  // ==================== Scoped Per-Shop Backup & Restore ====================

  async exportShopBackup(shopId: string): Promise<ShopBackupPayload> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    const shops = await this.listShops();
    const shop = shops.find((s) => s.id === shopId);
    if (!shop) throw new Error('SHOP_NOT_FOUND');

    const tx = shopDb.transaction(
      [SHOP_STORES.CUSTOMERS, SHOP_STORES.LEDGER, SHOP_STORES.WHATSAPP_LOGS],
      'readonly'
    );
    const [customers, ledgerEntries, whatsappLogs] = await Promise.all([
      reqToPromise<Customer[]>(tx.objectStore(SHOP_STORES.CUSTOMERS).getAll()),
      reqToPromise<LedgerEntry[]>(tx.objectStore(SHOP_STORES.LEDGER).getAll()),
      reqToPromise<WhatsAppReminderLog[]>(tx.objectStore(SHOP_STORES.WHATSAPP_LOGS).getAll()),
    ]);

    const now = new Date().toISOString();
    await this.updateSettings({ lastBackupAt: now });

    const data = { customers, ledgerEntries, whatsappLogs };
    const checksum = await sha256Hex(JSON.stringify(data));

    return {
      schemaVersion: SHOP_DB_VERSION,
      appName: 'Dokan Hisab',
      scope: 'single_shop_isolated',
      exportedAt: now,
      checksum,
      shop: {
        id: shop.id,
        name: shop.name,
        ownerName: shop.ownerName,
        phone: shop.phone,
        address: shop.address,
        openingCashPoisha: shop.openingCashPoisha,
        openingCashDate: shop.openingCashDate,
        receiptFooter: shop.receiptFooter,
      },
      data,
    };
  }

  async restoreShopBackup(shopId: string, payload: ShopBackupPayload): Promise<void> {
    const shopDb = await this.requireUnlockedShopDb(shopId);
    if (
      !payload ||
      payload.appName !== 'Dokan Hisab' ||
      payload.scope !== 'single_shop_isolated' ||
      !payload.data
    ) {
      throw new Error('INVALID_BACKUP_FILE');
    }

    const { customers, ledgerEntries, whatsappLogs } = payload.data;
    if (!Array.isArray(customers) || !Array.isArray(ledgerEntries) || !Array.isArray(whatsappLogs)) {
      throw new Error('CORRUPT_BACKUP_STRUCTURE');
    }

    // Verify checksum integrity
    const expectedChecksum = await sha256Hex(JSON.stringify(payload.data));
    if (payload.checksum && payload.checksum !== expectedChecksum) {
      throw new Error('BACKUP_CHECKSUM_MISMATCH');
    }

    // Verify integer poisha integrity on every ledger entry before mutating DB
    for (const entry of ledgerEntries) {
      assertIntegerPoisha(entry.totalPoisha, 'totalPoisha');
      assertIntegerPoisha(entry.cashDeltaPoisha, 'cashDeltaPoisha');
      assertIntegerPoisha(entry.bakiDeltaPoisha, 'bakiDeltaPoisha');
    }

    const tx = shopDb.transaction(
      [SHOP_STORES.CUSTOMERS, SHOP_STORES.LEDGER, SHOP_STORES.WHATSAPP_LOGS],
      'readwrite'
    );
    tx.objectStore(SHOP_STORES.CUSTOMERS).clear();
    tx.objectStore(SHOP_STORES.LEDGER).clear();
    tx.objectStore(SHOP_STORES.WHATSAPP_LOGS).clear();

    // Rebind all records strictly to the active isolated shopId
    for (const c of customers) tx.objectStore(SHOP_STORES.CUSTOMERS).put({ ...c, shopId });
    for (const e of ledgerEntries) tx.objectStore(SHOP_STORES.LEDGER).put({ ...e, shopId });
    for (const w of whatsappLogs) tx.objectStore(SHOP_STORES.WHATSAPP_LOGS).put({ ...w, shopId });
    await txDone(tx);
  }
}

let cachedService: ILocalDatabaseService | null = null;

/**
 * Returns the active local database service.
 * - Uses Electron main-process SQLite IPC when packaged in Electron (`window.dokanApi`).
 * - Uses per-shop isolated IndexedDB databases when running standalone in web/dev preview.
 */
export function getLocalDatabaseService(): ILocalDatabaseService {
  if (cachedService) return cachedService;
  if (typeof window !== 'undefined' && window.dokanApi) {
    cachedService = window.dokanApi;
    return cachedService;
  }
  cachedService = new IsolatedIndexedDbAdapter();
  return cachedService;
}
