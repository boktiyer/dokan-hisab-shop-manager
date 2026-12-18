import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppLanguage,
  AppRoute,
  AppSettings,
  Customer,
  CustomerWithBalance,
  LedgerEntry,
  Poisha,
  ShopProfile,
  WhatsAppReminderLog,
} from '../types/accounting';
import {
  ALL_PRO_FEATURES,
  type LicenseVerificationStatus,
  type ProFeatureId,
} from '../licensing/licenseTypes';
import { hasProFeature } from '../licensing/licenseService';
import { getLocalDatabaseService } from '../db/indexedDbAdapter';
import type {
  DatabaseDiagnostics,
  ILocalDatabaseService,
  RegisterShopAccountInput,
  RegisterShopAccountResult,
  VerifyPinResult,
} from '../db/databaseService';
import {
  computeCustomersWithBalances,
  computeShopCashInHand,
  computeTotalMarketBaki,
} from '../utils/ledgerMath';
import { formatBDT } from '../utils/money';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export interface RouteIntent {
  customerId?: string;
  prefillAmountPoisha?: Poisha;
  salesTab?: 'tally' | 'voucher';
  printDocument?:
    | { kind: 'daily_closing'; date: string }
    | { kind: 'customer_statement'; customerId: string }
    | { kind: 'voucher'; entryId: string }
    | { kind: 'baki_directory' }
    | { kind: 'expense_report'; fromDate: string; toDate: string };
}

interface AppContextValue {
  db: ILocalDatabaseService;
  loading: boolean;
  diagnostics: DatabaseDiagnostics | null;
  settings: AppSettings;
  lang: AppLanguage;
  shops: ShopProfile[];
  /** Currently unlocked shop ID (kept strictly in React memory, never localStorage) */
  unlockedShopId: string | null;
  activeShop: ShopProfile | null;
  customers: Customer[];
  customersWithBalances: CustomerWithBalance[];
  ledgerEntries: LedgerEntry[];
  whatsappLogs: WhatsAppReminderLog[];
  cashInHandPoisha: Poisha;
  totalMarketBakiPoisha: Poisha;
  licenseStatus: LicenseVerificationStatus;
  canUsePro: (feature: ProFeatureId) => boolean;
  isOnline: boolean;
  route: AppRoute;
  routeIntent: RouteIntent | null;
  navigate: (nextRoute: AppRoute, intent?: RouteIntent) => void;
  clearRouteIntent: () => void;
  refreshData: () => Promise<void>;
  /** Lock current shop and clear all financial records from memory */
  lockCurrentShop: () => Promise<void>;
  /** Verify local PIN and open ONLY that shop's isolated database */
  unlockShopWithPin: (shopId: string, pin: string) => Promise<VerifyPinResult>;
  registerNewShop: (input: RegisterShopAccountInput) => Promise<RegisterShopAccountResult>;
  createDemoShop: (pin: string) => Promise<RegisterShopAccountResult>;
  activateProLicense: (rawInput: string) => Promise<LicenseVerificationStatus>;
  removeProLicense: () => Promise<LicenseVerificationStatus>;
  updateSettings: (patch: Partial<Omit<AppSettings, 'id' | 'deviceId'>>) => Promise<void>;
  fmtMoney: (poisha: Poisha, opts?: { showSign?: boolean; symbol?: boolean }) => string;
  toast: ToastMessage | null;
  showToast: (text: string, kind?: ToastMessage['kind']) => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_SETTINGS: AppSettings = {
  id: 'app_settings',
  deviceId: '',
  activeShopId: '',
  language: 'bn',
  useBanglaDigits: true,
  alwaysShowPoisha: false,
  defaultWhatsappTemplate: 'polite',
};

const DEFAULT_LICENSE: LicenseVerificationStatus = {
  plan: 'pro',
  licenseType: 'free_forever',
  isValid: true,
  tamperDetected: false,
  reason: 'FREE_DEFAULT',
  enabledFeatures: [...ALL_PRO_FEATURES],
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const db = useMemo(() => getLocalDatabaseService(), []);

  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [shops, setShops] = useState<ShopProfile[]>([]);
  const [unlockedShopId, setUnlockedShopId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [whatsappLogs, setWhatsappLogs] = useState<WhatsAppReminderLog[]>([]);
  const [diagnostics, setDiagnostics] = useState<DatabaseDiagnostics | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseVerificationStatus>(DEFAULT_LICENSE);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [routeIntent, setRouteIntent] = useState<RouteIntent | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : false
  );

  const showToast = useCallback((text: string, kind: ToastMessage['kind'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToast({ id, kind, text });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  const clearShopMemory = useCallback(() => {
    setCustomers([]);
    setLedgerEntries([]);
    setWhatsappLogs([]);
  }, []);

  const loadUnlockedShopData = useCallback(
    async (shopId: string | null) => {
      if (!shopId || db.getUnlockedShopId() !== shopId) {
        clearShopMemory();
        const diag = await db.getDiagnostics(null);
        setDiagnostics(diag);
        return;
      }
      const [custList, ledList, waList, diag] = await Promise.all([
        db.listCustomers(shopId),
        db.listLedger(shopId),
        db.listWhatsAppLogs(shopId),
        db.getDiagnostics(shopId),
      ]);
      setCustomers(custList);
      setLedgerEntries(ledList);
      setWhatsappLogs(waList);
      setDiagnostics(diag);
    },
    [db, clearShopMemory]
  );

  const refreshData = useCallback(async () => {
    const [loadedSettings, loadedShops, loadedLicense] = await Promise.all([
      db.getSettings(),
      db.listShops(),
      db.getLicenseStatus(),
    ]);
    setSettings(loadedSettings);
    setShops(loadedShops);
    setLicenseStatus(loadedLicense);

    const currentUnlocked = db.getUnlockedShopId();
    setUnlockedShopId(currentUnlocked);
    await loadUnlockedShopData(currentUnlocked);
  }, [db, loadUnlockedShopData]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await db.initialize();
        if (mounted) {
          await refreshData();
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [db, refreshData]);

  const lockCurrentShop = useCallback(async () => {
    await db.lockActiveShop();
    setUnlockedShopId(null);
    clearShopMemory();
    setRoute('dashboard');
    setRouteIntent(null);
    const diag = await db.getDiagnostics(null);
    setDiagnostics(diag);
  }, [db, clearShopMemory]);

  const unlockShopWithPin = useCallback(
    async (shopId: string, pin: string): Promise<VerifyPinResult> => {
      clearShopMemory();
      const res = await db.verifyShopPin(shopId, pin);
      if (res.ok) {
        setUnlockedShopId(shopId);
        await refreshData();
        setRoute('dashboard');
      }
      return res;
    },
    [db, clearShopMemory, refreshData]
  );

  const registerNewShop = useCallback(
    async (input: RegisterShopAccountInput): Promise<RegisterShopAccountResult> => {
      clearShopMemory();
      const result = await db.registerShopAccount(input);
      // Keep user on recovery code confirmation before entering, but refresh shop list
      setUnlockedShopId(result.shop.id);
      await refreshData();
      setRoute('dashboard');
      return result;
    },
    [db, clearShopMemory, refreshData]
  );

  const createDemoShop = useCallback(
    async (pin: string): Promise<RegisterShopAccountResult> => {
      clearShopMemory();
      const result = await db.createDemoSandboxShop(pin);
      setUnlockedShopId(result.shop.id);
      await refreshData();
      setRoute('dashboard');
      return result;
    },
    [db, clearShopMemory, refreshData]
  );

  const activateProLicense = useCallback(
    async (rawInput: string): Promise<LicenseVerificationStatus> => {
      const next = await db.activateLicense(rawInput);
      setLicenseStatus(next);
      return next;
    },
    [db]
  );

  const removeProLicense = useCallback(async (): Promise<LicenseVerificationStatus> => {
    const next = await db.removeLicense();
    setLicenseStatus(next);
    return next;
  }, [db]);

  const updateSettings = useCallback(
    async (patch: Partial<Omit<AppSettings, 'id' | 'deviceId'>>) => {
      const updated = await db.updateSettings(patch);
      setSettings(updated);
    },
    [db]
  );

  const navigate = useCallback((nextRoute: AppRoute, intent?: RouteIntent) => {
    setRoute(nextRoute);
    setRouteIntent(intent ?? null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const clearRouteIntent = useCallback(() => setRouteIntent(null), []);

  const activeShop = useMemo(
    () => (unlockedShopId ? shops.find((s) => s.id === unlockedShopId) ?? null : null),
    [shops, unlockedShopId]
  );

  const customersWithBalances = useMemo(
    () => computeCustomersWithBalances(customers, ledgerEntries),
    [customers, ledgerEntries]
  );

  const cashInHandPoisha = useMemo(() => computeShopCashInHand(ledgerEntries), [ledgerEntries]);
  const totalMarketBakiPoisha = useMemo(
    () => computeTotalMarketBaki(ledgerEntries),
    [ledgerEntries]
  );

  const canUsePro = useCallback(
    (feature: ProFeatureId) => hasProFeature(licenseStatus, feature),
    [licenseStatus]
  );

  const fmtMoney = useCallback(
    (poisha: Poisha, opts?: { showSign?: boolean; symbol?: boolean }) =>
      formatBDT(poisha, {
        language: settings.language,
        useBanglaDigits: settings.useBanglaDigits,
        alwaysShowPoisha: settings.alwaysShowPoisha,
        showSign: opts?.showSign,
        symbol: opts?.symbol ?? true,
      }),
    [settings.language, settings.useBanglaDigits, settings.alwaysShowPoisha]
  );

  const value: AppContextValue = {
    db,
    loading,
    diagnostics,
    settings,
    lang: settings.language,
    shops,
    unlockedShopId,
    activeShop,
    customers,
    customersWithBalances,
    ledgerEntries,
    whatsappLogs,
    cashInHandPoisha,
    totalMarketBakiPoisha,
    licenseStatus,
    canUsePro,
    isOnline,
    route,
    routeIntent,
    navigate,
    clearRouteIntent,
    refreshData,
    lockCurrentShop,
    unlockShopWithPin,
    registerNewShop,
    createDemoShop,
    activateProLicense,
    removeProLicense,
    updateSettings,
    fmtMoney,
    toast,
    showToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
