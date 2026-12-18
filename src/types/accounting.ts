/**
 * Core Domain Types for Dokan Hisab (দোকান হিসাব)
 *
 * Monetary Rule:
 * Every monetary value is stored strictly as an integer in POISHA (100 poisha = 1 BDT).
 * Never store floating-point Taka values in the database.
 */

export type Poisha = number; // Must always be a safe integer

export type AppLanguage = 'bn' | 'en';

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank';

export type ExpenseCategory =
  | 'rent'
  | 'electricity'
  | 'salary'
  | 'tea_snacks'
  | 'transport'
  | 'maintenance'
  | 'other';

export type LedgerEntryType =
  | 'opening_cash'
  | 'opening_baki'
  | 'daily_sale'
  | 'manual_baki'
  | 'baki_collection'
  | 'expense'
  | 'reversal';

export type LedgerEntryStatus = 'posted' | 'reversed';

export type WhatsAppTemplateId = 'polite' | 'firm' | 'detailed';

export type WhatsAppLogAction = 'copied' | 'opened_whatsapp';

export type LocalUserRole = 'owner' | 'manager' | 'cashier';

/**
 * Shop Profile metadata stored in the local Master Registry.
 * Sensitive credential hashes live only in the registry's protected auth record
 * and are never leaked to other shops' isolated databases.
 */
export interface ShopProfile {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  /** Isolated per-shop local database namespace (e.g. DokanHisab_Shop_<id> or shops/<id>.sqlite) */
  dbNamespace: string;
  openingCashPoisha: Poisha;
  openingCashDate: string; // YYYY-MM-DD
  receiptFooter: string;
  isArchived: boolean;
  /** Marks an optional sandbox/demo shop distinct from real business shops */
  isDemo?: boolean;
  hasPinProtection: boolean;
  schemaVersion: number;
  createdAt: string;
}

/** Internal protected auth record persisted in local registry — NEVER stores plaintext PIN or recovery code */
export interface ShopAuthRecord {
  shopId: string;
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
  recoveryHash: string;
  recoverySalt: string;
  recoveryIterations: number;
  failedAttempts: number;
  lockedUntil: string | null; // ISO timestamp
  updatedAt: string;
}

/** Future Pro module: local employee accounts scoped strictly inside a single shop's isolated DB */
export interface LocalEmployeeAccount {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  role: Exclude<LocalUserRole, 'owner'>;
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
  isActive: boolean;
  createdAt: string;
}

export interface SchemaMigrationRecord {
  version: number;
  name: string;
  appliedAt: string;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  address: string;
  openingBakiPoisha: Poisha;
  openingBakiDate: string; // YYYY-MM-DD
  creditLimitPoisha?: Poisha;
  notes: string;
  isActive: boolean;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  shopId: string;
  voucherNo: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO 8601
  type: LedgerEntryType;
  customerId?: string;
  customerNameSnapshot?: string;
  /** Positive integer representing the primary amount of the transaction */
  totalPoisha: Poisha;
  /** Signed cash impact on shop cash register (+ inflow, - outflow) */
  cashDeltaPoisha: Poisha;
  /** Signed baki impact on customer receivable (+ customer owes more, - customer paid down due) */
  bakiDeltaPoisha: Poisha;
  paymentMethod?: PaymentMethod;
  expenseCategory?: ExpenseCategory;
  dueDate?: string;
  note: string;
  idempotencyKey?: string;
  status: LedgerEntryStatus;
  reversedByEntryId?: string;
  reversedEntryId?: string;
  reversedOriginalType?: LedgerEntryType;
  reversalReason?: string;
}

export interface WhatsAppReminderLog {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  phone: string;
  duePoishaAtTime: Poisha;
  templateId: WhatsAppTemplateId;
  messageText: string;
  /** Never claims delivery; strictly records local preparation or link open */
  action: WhatsAppLogAction;
  createdAt: string;
}

export interface AppSettings {
  id: 'app_settings';
  /** Persistent local installation identifier for offline license integrity binding */
  deviceId: string;
  activeShopId: string;
  language: AppLanguage;
  useBanglaDigits: boolean;
  alwaysShowPoisha: boolean;
  defaultWhatsappTemplate: WhatsAppTemplateId;
  lastBackupAt?: string;
}

export interface CustomerWithBalance extends Customer {
  outstandingBakiPoisha: Poisha;
  totalBakiGivenPoisha: Poisha;
  totalCollectedPoisha: Poisha;
  lastActivityDate?: string;
}

export interface PeriodFinancialSummary {
  /** Total sales billed in period (New Sale Cash + New Sale Baki) */
  totalSalesPoisha: Poisha;
  /** Cash received immediately from new daily sales (strictly separated from old baki collections) */
  newSaleCashPoisha: Poisha;
  /** New baki created from daily sales */
  newSaleBakiPoisha: Poisha;
  /** Direct manual baki added outside daily sales */
  manualBakiPoisha: Poisha;
  /** Cash/mobile payments collected specifically toward old baki */
  oldBakiCollectedPoisha: Poisha;
  /** Total cash received = newSaleCashPoisha + oldBakiCollectedPoisha */
  totalCashInPoisha: Poisha;
  /** Total shop expenses in period */
  totalExpensesPoisha: Poisha;
  /** Honest net cash flow = totalCashInPoisha - totalExpensesPoisha (NOT profit) */
  netCashFlowPoisha: Poisha;
  salesCount: number;
  collectionsCount: number;
  expensesCount: number;
}

/** Scoped per-shop backup payload — guarantees one shop's backup never mixes another shop's data */
export interface ShopBackupPayload {
  schemaVersion: number;
  appName: 'Dokan Hisab';
  scope: 'single_shop_isolated';
  exportedAt: string;
  checksum: string;
  shop: {
    id: string;
    name: string;
    ownerName: string;
    phone: string;
    address: string;
    openingCashPoisha: Poisha;
    openingCashDate: string;
    receiptFooter: string;
  };
  data: {
    customers: Customer[];
    ledgerEntries: LedgerEntry[];
    whatsappLogs: WhatsAppReminderLog[];
  };
}

export type AppRoute =
  | 'dashboard'
  | 'customers'
  | 'baki'
  | 'sales'
  | 'collections'
  | 'expenses'
  | 'calculator'
  | 'whatsapp'
  | 'reports'
  | 'printing'
  | 'backup'
  | 'shops'
  | 'license'
  | 'settings';
