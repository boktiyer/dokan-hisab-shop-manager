import type { AppLanguage, Poisha } from '../types/accounting';

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

/** Convert Latin digits to Bangla digits */
export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

/** Convert Bangla digits in user input to Latin digits for safe parsing */
export function fromBanglaDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => {
    const idx = BANGLA_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

/**
 * Safely parse a Taka string (accepts Bangla or English digits, optional commas, max 2 decimal places)
 * into an exact integer Poisha value WITHOUT floating-point drift.
 */
export function parseTakaToPoisha(raw: string): { ok: true; poisha: Poisha } | { ok: false; error: string } {
  const normalized = fromBanglaDigits(raw).replace(/,/g, '').replace(/৳/g, '').trim();
  if (!normalized) {
    return { ok: false, error: 'EMPTY' };
  }
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }
  const [takaPart, poishaPart = ''] = normalized.split('.');
  const takaInt = Number.parseInt(takaPart, 10);
  const poishaPadded = (poishaPart + '00').slice(0, 2);
  const poishaInt = Number.parseInt(poishaPadded, 10);

  if (!Number.isSafeInteger(takaInt) || !Number.isSafeInteger(poishaInt)) {
    return { ok: false, error: 'OVERFLOW' };
  }
  const total = takaInt * 100 + poishaInt;
  if (!Number.isSafeInteger(total) || total > 99_999_999_900) {
    return { ok: false, error: 'OVERFLOW' };
  }
  return { ok: true, poisha: total };
}

/** Format integer with South Asian / Bangladeshi comma grouping: 12,34,567 */
export function formatBangladeshiInteger(absTaka: number): string {
  const s = String(Math.trunc(Math.abs(absTaka)));
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${last3}`;
}

export interface FormatBDTOptions {
  language?: AppLanguage;
  useBanglaDigits?: boolean;
  alwaysShowPoisha?: boolean;
  showSign?: boolean;
  symbol?: boolean;
}

/** Format integer poisha to crisp BDT display string (e.g. ৳১২,৫০০ or ৳12,500.50) */
export function formatBDT(poisha: Poisha, options: FormatBDTOptions = {}): string {
  const {
    language = 'bn',
    useBanglaDigits = true,
    alwaysShowPoisha = false,
    showSign = false,
    symbol = true,
  } = options;

  const safePoisha = Number.isFinite(poisha) ? Math.round(poisha) : 0;
  const isNegative = safePoisha < 0;
  const abs = Math.abs(safePoisha);
  const taka = Math.floor(abs / 100);
  const remPoisha = abs % 100;

  const intStr = formatBangladeshiInteger(taka);
  const decStr = alwaysShowPoisha || remPoisha > 0 ? `.${String(remPoisha).padStart(2, '0')}` : '';
  const signPrefix = isNegative ? '-' : showSign && safePoisha > 0 ? '+' : '';
  const currencyPrefix = symbol ? '৳' : '';

  const formatted = `${signPrefix}${currencyPrefix}${intStr}${decStr}`;
  if (language === 'bn' && useBanglaDigits) {
    return toBanglaDigits(formatted);
  }
  return formatted;
}

/** Convert integer poisha to plain editable Taka string (e.g. "1250.50" or "1250") */
export function poishaToInputString(poisha: Poisha): string {
  const abs = Math.abs(Math.round(poisha));
  const taka = Math.floor(abs / 100);
  const rem = abs % 100;
  if (rem === 0) return String(taka);
  return `${taka}.${String(rem).padStart(2, '0')}`;
}

/** Format plain number / count according to language digit settings */
export function formatCount(val: number | string, language: AppLanguage, useBanglaDigits: boolean): string {
  const str = String(val);
  return language === 'bn' && useBanglaDigits ? toBanglaDigits(str) : str;
}

/** Assert an integer poisha value */
export function assertIntegerPoisha(value: number, fieldName: string): Poisha {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Invalid integer poisha value for ${fieldName}: ${value}`);
  }
  return value;
}
