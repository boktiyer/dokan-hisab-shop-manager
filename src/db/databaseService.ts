import type {
  AppSettings,
  Customer,
  ExpenseCategory,
  LedgerEntry,
  PaymentMethod,
  Poisha,
  SchemaMigrationRecord,
  ShopBackupPayload,
  ShopProfile,
  WhatsAppLogAction,
  WhatsAppReminderLog,
  WhatsAppTemplateId,
} from '../types/accounting';
import type { LicenseVerificationStatus } from '../licensing/licenseTypes';

export interface RegisterShopAccountInput {
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  pin: string;
  openingCashPoisha: Poisha;
  openingCashDate: string;
  receiptFooter?: string;
}

export interface RegisterShopAccountResult {
  shop: ShopProfile;
  /** Shown ONCE to the owner for offline PIN recovery — never stored in plain text */
  recoveryCode: string;
}

export interface VerifyPinResult {
  ok: boolean;
  error?: 'INVALID_PIN' | 'SHOP_NOT_FOUND' | 'LOCKED_OUT';
  lockedUntil?: string;
  remainingAttempts?: number;
}

export interface UpdateShopPatch {
  name?: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  receiptFooter?: string;
  isArchived?: boolean;
}

export interface CreateCustomerInput {
  shopId: string;
  name: string;
  phone: string;
  address: string;
  openingBakiPoisha: Poisha;
  openingBakiDate: string;
  creditLimitPoisha?: Poisha;
  notes?: string;
}

export interface UpdateCustomerPatch {
  name?: string;
  phone?: string;
  address?: string;
  creditLimitPoisha?: Poisha;
  notes?: string;
  isActive?: boolean;
}

export interface RecordSaleInput {
  shopId: string;
  date: string;
  customerId?: string;
  totalPoisha: Poisha;
  paidNowPoisha: Poisha;
  paymentMethod?: PaymentMethod;
  note?: string;
  idempotencyKey: string;
}

export interface RecordManualBakiInput {
  shopId: string;
  date: string;
  customerId: string;
  amountPoisha: Poisha;
  dueDate?: string;
  note?: string;
  idempotencyKey: string;
}

export interface RecordBakiCollectionInput {
  shopId: string;
  date: string;
  customerId: string;
  amountPoisha: Poisha;
  paymentMethod: PaymentMethod;
  note?: string;
  idempotencyKey: string;
  allowRecentDuplicate?: boolean;
}

export interface RecordExpenseInput {
  shopId: string;
  date: string;
  category: ExpenseCategory;
  amountPoisha: Poisha;
  paymentMethod?: PaymentMethod;
  note?: string;
  idempotencyKey: string;
}

export interface ReverseEntryInput {
  shopId: string;
  entryId: string;
  reason: string;
}

export interface AddWhatsAppLogInput {
  shopId: string;
  customerId: string;
  customerName: string;
  phone: string;
  duePoishaAtTime: Poisha;
  templateId: WhatsAppTemplateId;
  messageText: string;
  action: WhatsAppLogAction;
}

export interface DatabaseDiagnostics {
  engine: 'indexeddb-isolated' | 'electron-sqlite';
  registryDatabaseName: string;
  activeShopNamespace: string | null;
  schemaVersion: number;
  shopsCount: number;
  customersCount: number;
  ledgerEntriesCount: number;
  whatsappLogsCount: number;
  migrations: SchemaMigrationRecord[];
}

/**
 * Unified Multi-Shop Isolated Local Database Service Interface.
 *
 * Isolation Contract:
 * - Registry database holds ONLY shop profiles, salted auth hashes, app preferences, and signed license records.
 * - Every shop has its OWN isolated database (DokanHisab_Shop_<id> in IndexedDB, shops/<id>.sqlite in Electron).
 * - Financial operations require an unlocked session for the target shopId and cannot cross shop boundaries.
 */
export interface ILocalDatabaseService {
  readonly engine: 'indexeddb-isolated' | 'electron-sqlite';

  initialize(): Promise<void>;
  getDiagnostics(activeShopId?: string | null): Promise<DatabaseDiagnostics>;

  // App-wide settings (non-financial)
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<Omit<AppSettings, 'id' | 'deviceId'>>): Promise<AppSettings>;

  // Multi-shop registry & local offline PIN authentication
  listShops(): Promise<ShopProfile[]>;
  registerShopAccount(input: RegisterShopAccountInput): Promise<RegisterShopAccountResult>;
  createDemoSandboxShop(pin: string): Promise<RegisterShopAccountResult>;
  updateShop(shopId: string, patch: UpdateShopPatch): Promise<ShopProfile>;

  verifyShopPin(shopId: string, pin: string): Promise<VerifyPinResult>;
  lockActiveShop(): Promise<void>;
  getUnlockedShopId(): string | null;
  recoverShopPinWithCode(
    shopId: string,
    recoveryCode: string,
    newPin: string
  ): Promise<{ newRecoveryCode: string }>;
  changeShopPin(shopId: string, currentPin: string, newPin: string): Promise<void>;
  regenerateRecoveryCode(shopId: string, currentPin: string): Promise<{ newRecoveryCode: string }>;

  // Commercial Free-to-Pro offline cryptographic license management
  getLicenseStatus(): Promise<LicenseVerificationStatus>;
  activateLicense(rawLicenseInput: string): Promise<LicenseVerificationStatus>;
  removeLicense(): Promise<LicenseVerificationStatus>;

  // Strictly isolated per-shop financial operations (require unlocked session for shopId)
  listCustomers(shopId: string): Promise<Customer[]>;
  createCustomer(input: CreateCustomerInput): Promise<Customer>;
  updateCustomer(shopId: string, customerId: string, patch: UpdateCustomerPatch): Promise<Customer>;

  listLedger(shopId: string): Promise<LedgerEntry[]>;
  recordSale(input: RecordSaleInput): Promise<LedgerEntry>;
  recordManualBaki(input: RecordManualBakiInput): Promise<LedgerEntry>;
  recordBakiCollection(input: RecordBakiCollectionInput): Promise<LedgerEntry>;
  recordExpense(input: RecordExpenseInput): Promise<LedgerEntry>;
  reverseEntry(input: ReverseEntryInput): Promise<LedgerEntry>;

  listWhatsAppLogs(shopId: string): Promise<WhatsAppReminderLog[]>;
  addWhatsAppLog(input: AddWhatsAppLogInput): Promise<WhatsAppReminderLog>;

  // Scoped per-shop backup & restore (never leaks across shops)
  exportShopBackup(shopId: string): Promise<ShopBackupPayload>;
  restoreShopBackup(shopId: string, payload: ShopBackupPayload): Promise<void>;
}

declare global {
  interface Window {
    dokanApi?: ILocalDatabaseService;
  }
}
