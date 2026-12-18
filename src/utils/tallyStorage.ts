import type { PaymentMethod, Poisha } from '../types/accounting';

export interface TallySaleItem {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  amountPoisha: Poisha;
  itemNote: string;
  paymentMethod: PaymentMethod;
  postedEntryId?: string;
  postedAt?: string;
}

export interface TallyDateSummary {
  dateItems: TallySaleItem[];
  totalCount: number;
  totalPoisha: Poisha;
  averagePoisha: Poisha;
  unpostedCount: number;
  unpostedPoisha: Poisha;
  postedCount: number;
  postedPoisha: Poisha;
  byMethod: Record<PaymentMethod, Poisha>;
}

export interface TallyDailyOverview {
  date: string;
  count: number;
  totalPoisha: Poisha;
  unpostedCount: number;
  unpostedPoisha: Poisha;
}

function getStorageKey(shopId: string): string {
  return `dokan_hisab_tally_v1:${shopId}`;
}

export function loadShopTallyItems(shopId: string): TallySaleItem[] {
  if (typeof window === 'undefined' || !shopId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TallySaleItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.date === 'string' &&
        typeof item.amountPoisha === 'number' &&
        Number.isFinite(item.amountPoisha) &&
        item.amountPoisha > 0
    );
  } catch {
    return [];
  }
}

export function saveShopTallyItems(shopId: string, items: TallySaleItem[]): void {
  if (typeof window === 'undefined' || !shopId) return;
  try {
    window.localStorage.setItem(getStorageKey(shopId), JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function summarizeTallyForDate(items: TallySaleItem[], date: string): TallyDateSummary {
  const dateItems = items.filter((item) => item.date === date);
  const byMethod: Record<PaymentMethod, Poisha> = {
    cash: 0,
    bkash: 0,
    nagad: 0,
    rocket: 0,
    bank: 0,
  };

  let totalPoisha = 0;
  let unpostedCount = 0;
  let unpostedPoisha = 0;
  let postedCount = 0;
  let postedPoisha = 0;

  for (const item of dateItems) {
    totalPoisha += item.amountPoisha;
    const method: PaymentMethod =
      item.paymentMethod in byMethod ? item.paymentMethod : 'cash';
    byMethod[method] += item.amountPoisha;

    if (item.postedEntryId) {
      postedCount += 1;
      postedPoisha += item.amountPoisha;
    } else {
      unpostedCount += 1;
      unpostedPoisha += item.amountPoisha;
    }
  }

  const totalCount = dateItems.length;
  const averagePoisha = totalCount > 0 ? Math.round(totalPoisha / totalCount) : 0;

  return {
    dateItems,
    totalCount,
    totalPoisha,
    averagePoisha,
    unpostedCount,
    unpostedPoisha,
    postedCount,
    postedPoisha,
    byMethod,
  };
}

export function getTallyDailySummaries(items: TallySaleItem[]): TallyDailyOverview[] {
  const grouped = new Map<string, TallyDailyOverview>();

  for (const item of items) {
    const existing = grouped.get(item.date) ?? {
      date: item.date,
      count: 0,
      totalPoisha: 0,
      unpostedCount: 0,
      unpostedPoisha: 0,
    };
    existing.count += 1;
    existing.totalPoisha += item.amountPoisha;
    if (!item.postedEntryId) {
      existing.unpostedCount += 1;
      existing.unpostedPoisha += item.amountPoisha;
    }
    grouped.set(item.date, existing);
  }

  return Array.from(grouped.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30);
}
