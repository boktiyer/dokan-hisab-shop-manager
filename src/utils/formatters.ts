import { AppLanguage } from '../types/models';

export const DHAKA_TIMEZONE = 'Asia/Dhaka';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)]);
}

/**
 * Format BDT currency cleanly using South Asian / Bangladeshi comma grouping.
 */
export function formatBDT(amount: number, lang: AppLanguage = 'bn'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const isNegative = safeAmount < 0;
  const abs = Math.abs(safeAmount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  const prefix = isNegative ? '-৳ ' : '৳ ';
  return lang === 'bn' ? `${prefix}${toBengaliDigits(formatted)}` : `${prefix}${formatted}`;
}

export function formatNumber(value: number, lang: AppLanguage = 'bn'): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(safe);
  return lang === 'bn' ? toBengaliDigits(formatted) : formatted;
}

/**
 * Get current date string (YYYY-MM-DD) in Asia/Dhaka timezone.
 */
export function getDhakaTodayISO(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Return an ISO date string shifted by deltaDays from Dhaka today.
 */
export function getDhakaRelativeDateISO(deltaDays: number): string {
  const todayStr = getDhakaTodayISO();
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format YYYY-MM-DD or ISO timestamp into readable Dhaka date.
 */
export function formatDhakaDate(dateInput: string, lang: AppLanguage = 'bn'): string {
  if (!dateInput) return '—';
  try {
    const dt = dateInput.length === 10 ? new Date(`${dateInput}T12:00:00+06:00`) : new Date(dateInput);
    const formatted = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: DHAKA_TIMEZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
    return formatted;
  } catch {
    return dateInput;
  }
}

export function formatDhakaTime(isoInput: string, lang: AppLanguage = 'bn'): string {
  if (!isoInput) return '';
  try {
    const dt = new Date(isoInput);
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: DHAKA_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(dt);
  } catch {
    return '';
  }
}

export function formatDhakaShortDay(dateStr: string, lang: AppLanguage = 'bn'): string {
  try {
    const dt = new Date(`${dateStr}T12:00:00+06:00`);
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      timeZone: DHAKA_TIMEZONE,
      day: 'numeric',
      month: 'short',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

/**
 * Normalize Bangladeshi mobile numbers to international format (8801XXXXXXXXX) for WhatsApp links.
 */
export function normalizeBDPhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01')) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeBDPhoneForWhatsApp(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
