export type LicensePlan = 'free' | 'pro';

export type LicenseType = 'free_forever' | 'annual' | 'lifetime';

export type ProFeatureId =
  | 'advanced_reports'
  | 'advanced_pdf_statements'
  | 'premium_backup'
  | 'advanced_analytics'
  | 'multiple_employees';

export const ALL_PRO_FEATURES: ProFeatureId[] = [
  'advanced_reports',
  'advanced_pdf_statements',
  'premium_backup',
  'advanced_analytics',
  'multiple_employees',
];

export interface SignedLicensePayload {
  licenseId: string;
  product: 'Dokan Hisab';
  plan: 'pro';
  licenseType: 'annual' | 'lifetime';
  issuedTo: string;
  shopPhone?: string;
  issuedAt: string; // YYYY-MM-DD
  /** null for Lifetime licenses */
  expiresAt: string | null;
  maxShops: number;
  /** Optional device binding; null means portable across user's Windows PC */
  deviceId: string | null;
  features: ProFeatureId[];
}

export interface SignedLicenseFile {
  format: 'dokan-hisab-license-v1';
  algorithm: 'ECDSA-P256-SHA256';
  keyId: string;
  payload: SignedLicensePayload;
  /** Base64URL-encoded IEEE P1363 ECDSA P-256 signature over canonical JSON payload */
  signature: string;
}

export interface StoredLicenseRecord {
  id: 'active_license';
  licenseFile: SignedLicenseFile;
  activatedAt: string;
  lastVerifiedAt: string;
  /** Tamper-detection digest binding the stored record to this local installation */
  localIntegritySeal: string;
}

export interface LicenseVerificationStatus {
  plan: LicensePlan;
  licenseType: LicenseType;
  isValid: boolean;
  tamperDetected: boolean;
  reason?:
    | 'FREE_DEFAULT'
    | 'VALID_PRO'
    | 'INVALID_FORMAT'
    | 'INVALID_SIGNATURE'
    | 'EXPIRED'
    | 'DEVICE_MISMATCH'
    | 'CLOCK_ROLLBACK'
    | 'TAMPERED_STORAGE';
  payload?: SignedLicensePayload;
  activatedAt?: string;
  enabledFeatures: ProFeatureId[];
}

export const FREE_FEATURES_LIST: Array<{ bn: string; en: string }> = [
  { bn: 'ড্যাশবোর্ড ও দৈনিক হিসাব সারসংক্ষেপ', en: 'Dashboard & Daily Cash Summary' },
  { bn: 'কাস্টমার ব্যবস্থাপনা ও প্রারম্ভিক জের', en: 'Customer Management & Opening Balances' },
  { bn: 'দৈনিক বিক্রি (নগদ ও আংশিক বাকি)', en: 'Daily Sales (Cash & Partial Baki)' },
  { bn: 'বাকি খাতা ও বকেয়া হিসাব', en: 'Baki Management & Ledger' },
  { bn: 'পুরানো বাকি আদায় (ডুপ্লিকেট সুরক্ষাসহ)', en: 'Old Baki Collection (Duplicate Protected)' },
  { bn: 'দোকানের খরচ ব্যবস্থাপনা', en: 'Expense Management' },
  { bn: 'স্মার্ট ক্যালকুলেটর ও খুচরা ফেরত হিসাব', en: 'Smart Calculator & Change Helper' },
  { bn: 'অফলাইন হোয়াটসঅ্যাপ রিমাইন্ডার প্রস্তুতি', en: 'Offline WhatsApp Reminder Preparation' },
  { bn: 'মৌলিক রিপোর্ট, প্রিন্ট ও স্ট্যান্ডার্ড ব্যাকআপ', en: 'Basic Reports, Printing & Standard Backup' },
];

export const PRO_FEATURES_META: Record<
  ProFeatureId,
  { titleBn: string; titleEn: string; descBn: string; descEn: string }
> = {
  advanced_reports: {
    titleBn: 'অ্যাডভান্সড রিপোর্ট ও তুলনামূলক বিশ্লেষণ',
    titleEn: 'Advanced Reports & Period Comparison',
    descBn: 'মাসিক তুলনা, বকেয়া বয়স (Aging) রিপোর্ট এবং বিস্তারিত ক্যাশ-ফ্লো বিশ্লেষণ।',
    descEn: 'Month-over-month comparisons, baki aging buckets, and deep cash-flow reports.',
  },
  advanced_pdf_statements: {
    titleBn: 'অ্যাডভান্সড PDF স্টেটমেন্ট প্যাক',
    titleEn: 'Advanced PDF Statement Packs',
    descBn: 'এক ক্লিকে সকল কাস্টমারের ব্র্যান্ডেড স্টেটমেন্ট ও অডিট রিপোর্ট PDF তৈরি।',
    descEn: 'Batch branded customer statements and executive audit-ready PDF reports.',
  },
  premium_backup: {
    titleBn: 'পাসওয়ার্ড-সুরক্ষিত এনক্রিপ্টেড ব্যাকআপ',
    titleEn: 'Encrypted Password-Protected Backups',
    descBn: 'AES-256 এনক্রিপ্টেড ব্যাকআপ ফাইল তৈরি ও নিরাপদ রিস্টোর সুবিধা।',
    descEn: 'AES-256-GCM encrypted backup files so USB/external copies stay private.',
  },
  advanced_analytics: {
    titleBn: 'অ্যাডভান্সড অ্যানালিটিক্স ও ঝুঁকি সতর্কতা',
    titleEn: 'Advanced Analytics & Baki Risk Insights',
    descBn: 'বকেয়া আদায়ের হার, ক্রেডিট সীমা অতিক্রম সতর্কতা ও শীর্ষ কাস্টমার ট্রেন্ড।',
    descEn: 'Collection velocity, credit-limit risk alerts, and customer payment trends.',
  },
  multiple_employees: {
    titleBn: 'একাধিক কর্মচারী (ক্যাশিয়ার / ম্যানেজার) অ্যাকাউন্ট',
    titleEn: 'Multiple Local Employee Accounts',
    descBn: 'একই দোকানে মালিকের পাশাপাশি কর্মচারীদের জন্য আলাদা পিন ও সীমিত অনুমতি।',
    descEn: 'Separate local PIN accounts for cashiers and managers with role permissions.',
  },
};
