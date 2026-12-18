import type { AppLanguage } from '../types/accounting';
import { toBanglaDigits } from './money';

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local calendar date YYYY-MM-DD without UTC off-by-one shifts */
export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getMonthStartISO(refISO: string = getTodayISO()): string {
  return `${refISO.slice(0, 7)}-01`;
}

export function getPrevMonthRange(refISO: string = getTodayISO()): { from: string; to: string } {
  const [y, m] = refISO.split('-').map(Number);
  const firstOfThisMonth = new Date(y, (m || 1) - 1, 1);
  const lastOfPrev = new Date(firstOfThisMonth.getTime() - 86400000);
  const py = lastOfPrev.getFullYear();
  const pm = String(lastOfPrev.getMonth() + 1).padStart(2, '0');
  const pd = String(lastOfPrev.getDate()).padStart(2, '0');
  return {
    from: `${py}-${pm}-01`,
    to: `${py}-${pm}-${pd}`,
  };
}

export function formatDisplayDate(
  isoDate: string | undefined,
  language: AppLanguage,
  useBanglaDigits: boolean
): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  if (language === 'bn') {
    const label = `${d} ${BN_MONTHS[m - 1] ?? ''} ${y}`;
    return useBanglaDigits ? toBanglaDigits(label) : label;
  }
  return `${String(d).padStart(2, '0')} ${EN_MONTHS[m - 1] ?? ''} ${y}`;
}

export function formatDisplayTime(
  isoTimestamp: string,
  language: AppLanguage,
  useBanglaDigits: boolean
): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  let hours = dt.getHours();
  const minutes = String(dt.getMinutes()).padStart(2, '0');
  const isPm = hours >= 12;
  hours = hours % 12 || 12;
  const suffix = language === 'bn' ? (isPm ? 'অপরাহ্ণ' : 'পূর্বাহ্ণ') : isPm ? 'PM' : 'AM';
  const text = `${hours}:${minutes} ${suffix}`;
  return language === 'bn' && useBanglaDigits ? toBanglaDigits(text) : text;
}

/** Normalize Bangladeshi mobile numbers into digits suitable for wa.me (e.g. 8801712345678) */
export function normalizeBDPhoneForWhatsApp(phone: string): string | null {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('880') && digits.length === 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return null;
}

export function isValidBDPhone(phone: string): boolean {
  if (!phone.trim()) return true; // optional in some forms
  const digits = phone.replace(/[^\d]/g, '');
  return (
    (digits.startsWith('01') && digits.length === 11) ||
    (digits.startsWith('8801') && digits.length === 13)
  );
}
