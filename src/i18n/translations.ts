import type {
  AppLanguage,
  AppRoute,
  ExpenseCategory,
  LedgerEntryType,
  PaymentMethod,
} from '../types/accounting';

export const NAV_LABELS: Record<AppRoute, { bn: string; en: string }> = {
  dashboard: { bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
  sales: { bn: 'দৈনিক বিক্রি', en: 'Daily Sales' },
  collections: { bn: 'বাকি আদায়', en: 'Payment Collection' },
  baki: { bn: 'বাকি খাতা', en: 'Baki Management' },
  customers: { bn: 'কাস্টমার', en: 'Customers' },
  expenses: { bn: 'খরচ', en: 'Expenses' },
  whatsapp: { bn: 'হোয়াটসঅ্যাপ রিমাইন্ডার', en: 'WhatsApp Reminders' },
  calculator: { bn: 'স্মার্ট ক্যালকুলেটর', en: 'Smart Calculator' },
  reports: { bn: 'রিপোর্ট ও খাতা', en: 'Reports & Ledger' },
  printing: { bn: 'প্রিন্ট ও পিডিএফ', en: 'Print & PDF' },
  backup: { bn: 'ব্যাকআপ ও রিস্টোর', en: 'Backup & Restore' },
  shops: { bn: 'দোকান প্রোফাইল', en: 'Shop Profiles' },
  license: { bn: 'সকল ফ্রি ও প্রো ফিচার', en: 'All Free & Pro Features' },
  settings: { bn: 'সেটিংস ও নিরাপত্তা', en: 'Settings & Security' },
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, { bn: string; en: string }> = {
  rent: { bn: 'দোকান ভাড়া', en: 'Shop Rent' },
  electricity: { bn: 'বিদ্যুৎ ও গ্যাস বিল', en: 'Electricity & Utility' },
  salary: { bn: 'কর্মচারী বেতন', en: 'Staff Salary' },
  tea_snacks: { bn: 'চা-নাস্তা ও আপ্যায়ন', en: 'Tea & Snacks' },
  transport: { bn: 'যাতায়াত ও ভ্যান ভাড়া', en: 'Transport & Delivery' },
  maintenance: { bn: 'মেরামত ও রক্ষণাবেক্ষণ', en: 'Maintenance' },
  other: { bn: 'অন্যান্য খরচ', en: 'Other Expense' },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, { bn: string; en: string }> = {
  cash: { bn: 'নগদ (ক্যাশ)', en: 'Cash' },
  bkash: { bn: 'বিকাশ', en: 'bKash' },
  nagad: { bn: 'নগদ (মোবাইল)', en: 'Nagad' },
  rocket: { bn: 'রকেট', en: 'Rocket' },
  bank: { bn: 'ব্যাংক', en: 'Bank' },
};

export const LEDGER_TYPE_LABELS: Record<LedgerEntryType, { bn: string; en: string }> = {
  opening_cash: { bn: 'প্রারম্ভিক নগদ', en: 'Opening Cash' },
  opening_baki: { bn: 'পূর্বের বকেয়া', en: 'Opening Baki' },
  daily_sale: { bn: 'দৈনিক বিক্রি', en: 'Daily Sale' },
  manual_baki: { bn: 'সরাসরি বাকি', en: 'Direct Baki' },
  baki_collection: { bn: 'পুরানো বাকি আদায়', en: 'Old Baki Collection' },
  expense: { bn: 'দোকানের খরচ', en: 'Shop Expense' },
  reversal: { bn: 'সমন্বয় (বাতিল)', en: 'Reversal Entry' },
};

export function pick(lang: AppLanguage, bn: string, en: string): string {
  return lang === 'bn' ? bn : en;
}

export function translateErrorCode(code: string, lang: AppLanguage): string {
  const map: Record<string, { bn: string; en: string }> = {
    INVALID_AMOUNT: {
      bn: 'অনুগ্রহ করে শূন্যের চেয়ে বড় সঠিক টাকার পরিমাণ দিন।',
      en: 'Please enter a valid amount greater than zero.',
    },
    PAID_EXCEEDS_TOTAL: {
      bn: 'নগদ জমার পরিমাণ মোট বিক্রির চেয়ে বেশি হতে পারবে না।',
      en: 'Cash paid now cannot exceed the total sale amount.',
    },
    CUSTOMER_REQUIRED_FOR_BAKI: {
      bn: 'বাকি থাকলে অবশ্যই একজন কাস্টমার নির্বাচন করতে হবে।',
      en: 'A customer must be selected when there is a baki balance.',
    },
    DUPLICATE_SUBMISSION: {
      bn: 'এই এন্ট্রি ইতিমধ্যেই সংরক্ষণ করা হয়েছে (ডুপ্লিকেট প্রতিরোধ)।',
      en: 'This entry has already been saved (duplicate prevented).',
    },
    DUPLICATE_PAYMENT: {
      bn: 'এই পেমেন্ট ইতিমধ্যেই গ্রহণ করা হয়েছে। ডুপ্লিকেট পেমেন্ট বন্ধ করা হয়েছে।',
      en: 'This payment was already recorded. Duplicate payment blocked.',
    },
    RECENT_DUPLICATE_PAYMENT: {
      bn: 'একই কাস্টমারের সমপরিমাণ পেমেন্ট মাত্র কিছুক্ষণ আগে নেওয়া হয়েছে। নিশ্চিত হয়ে পুনরায় চেষ্টা করুন।',
      en: 'An identical payment for this customer was just recorded. Confirm if this is a separate payment.',
    },
    NO_OUTSTANDING_BAKI: {
      bn: 'এই কাস্টমারের কোনো বকেয়া বাকি নেই।',
      en: 'This customer has no outstanding baki balance.',
    },
    COLLECTION_EXCEEDS_BAKI: {
      bn: 'আদায়ের পরিমাণ কাস্টমারের বর্তমান বকেয়ার চেয়ে বেশি হতে পারবে না।',
      en: 'Collection amount cannot exceed the customer’s current outstanding baki.',
    },
    REVERSAL_REASON_REQUIRED: {
      bn: 'এন্ট্রি বাতিল/সমন্বয় করতে অবশ্যই কারণ লিখতে হবে।',
      en: 'A reason is required to reverse a financial entry.',
    },
    ALREADY_REVERSED: {
      bn: 'এই এন্ট্রি আগেই বাতিল (সমন্বয়) করা হয়েছে।',
      en: 'This entry has already been reversed.',
    },
    CANNOT_REVERSE_REVERSAL: {
      bn: 'সমন্বয় এন্ট্রি পুনরায় বাতিল করা যায় না।',
      en: 'A reversal entry cannot be reversed again.',
    },
    INVALID_BACKUP_FILE: {
      bn: 'সঠিক দোকান হিসাব ব্যাকআপ ফাইল নয়।',
      en: 'Not a valid Dokan Hisab backup file.',
    },
    CORRUPT_BACKUP_STRUCTURE: {
      bn: 'ব্যাকআপ ফাইলের ডেটা অসম্পূর্ণ বা ক্ষতিগ্রস্ত।',
      en: 'Backup file structure is incomplete or corrupted.',
    },
    BACKUP_CHECKSUM_MISMATCH: {
      bn: 'ব্যাকআপ ফাইলটি পরিবর্তিত বা ক্ষতিগ্রস্ত হয়েছে (চেকসাম মেলেনি)।',
      en: 'Backup file integrity check failed (checksum mismatch).',
    },
    INVALID_PIN: {
      bn: 'পিন / পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।',
      en: 'Incorrect PIN / password. Please try again.',
    },
    INVALID_PIN_LENGTH: {
      bn: 'পিন / পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।',
      en: 'PIN / password must be at least 4 characters long.',
    },
    LOCKED_OUT: {
      bn: 'একাধিক ভুল পিনের কারণে নিরাপত্তার স্বার্থে ১ মিনিটের জন্য লক করা হয়েছে।',
      en: 'Too many failed attempts. Temporarily locked for 1 minute.',
    },
    INVALID_RECOVERY_CODE: {
      bn: 'অফলাইন রিকভারি কোডটি সঠিক নয়।',
      en: 'Invalid offline recovery code.',
    },
    SHOP_SESSION_LOCKED: {
      bn: 'দোকানের হিসাব লক করা আছে। অনুগ্রহ করে পিন দিয়ে আনলক করুন।',
      en: 'Shop database is locked. Please unlock with your PIN.',
    },
    REQUIRED_SHOP_FIELDS: {
      bn: 'দোকানের নাম ও মালিকের নাম লেখা আবশ্যক।',
      en: 'Shop name and owner name are required.',
    },
    INVALID_LICENSE_FORMAT: {
      bn: 'লাইসেন্স ফাইল বা অ্যাক্টিভেশন কী-এর ফরম্যাট সঠিক নয়।',
      en: 'Invalid license file or activation key format.',
    },
    INVALID_SIGNATURE: {
      bn: 'ডিজিটাল স্বাক্ষর যাচাই ব্যর্থ হয়েছে। এটি বৈধ প্রো লাইসেন্স নয়।',
      en: 'Cryptographic signature verification failed. This is not a valid signed Pro license.',
    },
    EXPIRED: {
      bn: 'এই প্রো লাইসেন্সের মেয়াদ শেষ হয়ে গেছে। ফ্রি সংস্করণ সচল থাকবে।',
      en: 'This Pro license has expired. Free features remain permanently available.',
    },
    DEVICE_MISMATCH: {
      bn: 'এই লাইসেন্সটি অন্য একটি কম্পিউটারের জন্য নির্ধারিত।',
      en: 'This license is bound to a different computer.',
    },
    CLOCK_ROLLBACK: {
      bn: 'কম্পিউটারের তারিখ/সময় পেছানো শনাক্ত হয়েছে। সিস্টেম ঘড়ি ঠিক করুন।',
      en: 'System clock rollback detected. Please check your computer date and time.',
    },
    TAMPERED_STORAGE: {
      bn: 'লাইসেন্স রেকর্ডে অননুমোদিত পরিবর্তন শনাক্ত হয়েছে।',
      en: 'Tampering detected in stored license record.',
    },
  };
  const found = map[code];
  if (found) return lang === 'bn' ? found.bn : found.en;
  return lang === 'bn' ? `ত্রুটি ঘটেছে: ${code}` : `Error: ${code}`;
}
