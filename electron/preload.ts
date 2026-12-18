/**
 * Electron Preload Script (Secure Context Bridge)
 *
 * Exposes a strictly typed local database & licensing IPC bridge (`window.dokanApi`)
 * to the React renderer without enabling nodeIntegration or exposing filesystem/SQLite handles.
 * All queries are parameterized and executed strictly inside the Electron main process.
 */

export const ELECTRON_IPC_CHANNELS = {
  INITIALIZE: 'dokan:initialize',
  GET_DIAGNOSTICS: 'dokan:getDiagnostics',
  GET_SETTINGS: 'dokan:getSettings',
  UPDATE_SETTINGS: 'dokan:updateSettings',

  // Multi-shop registry & local PIN authentication
  LIST_SHOPS: 'dokan:listShops',
  REGISTER_SHOP_ACCOUNT: 'dokan:registerShopAccount',
  CREATE_DEMO_SANDBOX_SHOP: 'dokan:createDemoSandboxShop',
  UPDATE_SHOP: 'dokan:updateShop',
  VERIFY_SHOP_PIN: 'dokan:verifyShopPin',
  LOCK_ACTIVE_SHOP: 'dokan:lockActiveShop',
  RECOVER_SHOP_PIN: 'dokan:recoverShopPin',
  CHANGE_SHOP_PIN: 'dokan:changeShopPin',
  REGENERATE_RECOVERY_CODE: 'dokan:regenerateRecoveryCode',

  // Offline Free-to-Pro signed license management
  GET_LICENSE_STATUS: 'dokan:getLicenseStatus',
  ACTIVATE_LICENSE: 'dokan:activateLicense',
  REMOVE_LICENSE: 'dokan:removeLicense',

  // Strictly isolated per-shop financial operations
  LIST_CUSTOMERS: 'dokan:listCustomers',
  CREATE_CUSTOMER: 'dokan:createCustomer',
  UPDATE_CUSTOMER: 'dokan:updateCustomer',
  LIST_LEDGER: 'dokan:listLedger',
  RECORD_SALE: 'dokan:recordSale',
  RECORD_MANUAL_BAKI: 'dokan:recordManualBaki',
  RECORD_BAKI_COLLECTION: 'dokan:recordBakiCollection',
  RECORD_EXPENSE: 'dokan:recordExpense',
  REVERSE_ENTRY: 'dokan:reverseEntry',
  LIST_WHATSAPP_LOGS: 'dokan:listWhatsAppLogs',
  ADD_WHATSAPP_LOG: 'dokan:addWhatsAppLog',

  // Scoped per-shop backup & restore + native PDF export
  EXPORT_SHOP_BACKUP: 'dokan:exportShopBackup',
  RESTORE_SHOP_BACKUP: 'dokan:restoreShopBackup',
  PRINT_PDF: 'dokan:printToPdf',
} as const;
