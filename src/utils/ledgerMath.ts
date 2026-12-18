import type {
  Customer,
  CustomerWithBalance,
  ExpenseCategory,
  LedgerEntry,
  PeriodFinancialSummary,
  Poisha,
} from '../types/accounting';

/**
 * Compute exact customer balances purely from the auditable ledger entries.
 * Because reversals carry negative bakiDeltaPoisha, summing all entries for a customer
 * always yields the exact reconciled outstanding baki.
 */
export function computeCustomersWithBalances(
  customers: Customer[],
  ledgerEntries: LedgerEntry[]
): CustomerWithBalance[] {
  const balanceMap = new Map<
    string,
    { outstanding: Poisha; totalGiven: Poisha; totalCollected: Poisha; lastDate?: string }
  >();

  for (const entry of ledgerEntries) {
    if (!entry.customerId) continue;
    const current = balanceMap.get(entry.customerId) ?? {
      outstanding: 0,
      totalGiven: 0,
      totalCollected: 0,
      lastDate: undefined,
    };

    current.outstanding += entry.bakiDeltaPoisha;

    if (entry.bakiDeltaPoisha > 0) {
      current.totalGiven += entry.bakiDeltaPoisha;
    } else if (entry.bakiDeltaPoisha < 0) {
      current.totalCollected += Math.abs(entry.bakiDeltaPoisha);
    }

    if (!current.lastDate || entry.date > current.lastDate) {
      current.lastDate = entry.date;
    }
    balanceMap.set(entry.customerId, current);
  }

  return customers.map((c) => {
    const stats = balanceMap.get(c.id);
    return {
      ...c,
      outstandingBakiPoisha: stats?.outstanding ?? 0,
      totalBakiGivenPoisha: stats?.totalGiven ?? 0,
      totalCollectedPoisha: stats?.totalCollected ?? 0,
      lastActivityDate: stats?.lastDate ?? c.openingBakiDate,
    };
  });
}

/**
 * Calculate exact cash in hand for a shop from all posted + reversal entries
 * (includes opening_cash + newSaleCash + oldBakiCollected - expenses ± reversals).
 */
export function computeShopCashInHand(ledgerEntries: LedgerEntry[]): Poisha {
  let cash = 0;
  for (const entry of ledgerEntries) {
    cash += entry.cashDeltaPoisha;
  }
  return cash;
}

/**
 * Calculate total market baki receivable across all customers for a shop.
 */
export function computeTotalMarketBaki(ledgerEntries: LedgerEntry[]): Poisha {
  let baki = 0;
  for (const entry of ledgerEntries) {
    baki += entry.bakiDeltaPoisha;
  }
  return baki;
}

/**
 * Compute an honest, auditable period financial summary.
 * - Strictly separates New Sale Cash from Old Baki Collected.
 * - Reversed entries are cleanly netted so totals never lie while audit history remains intact.
 * - Never invents fake profit figures (reports Net Cash Flow only).
 */
export function computePeriodSummary(
  ledgerEntries: LedgerEntry[],
  fromDate?: string,
  toDate?: string
): PeriodFinancialSummary {
  const summary: PeriodFinancialSummary = {
    totalSalesPoisha: 0,
    newSaleCashPoisha: 0,
    newSaleBakiPoisha: 0,
    manualBakiPoisha: 0,
    oldBakiCollectedPoisha: 0,
    totalCashInPoisha: 0,
    totalExpensesPoisha: 0,
    netCashFlowPoisha: 0,
    salesCount: 0,
    collectionsCount: 0,
    expensesCount: 0,
  };

  for (const entry of ledgerEntries) {
    if (fromDate && entry.date < fromDate) continue;
    if (toDate && entry.date > toDate) continue;

    // Only count active posted entries for period operational totals so reversed mistakes
    // are accurately excluded from the period total while remaining visible in the audit ledger.
    if (entry.status === 'reversed') continue;

    switch (entry.type) {
      case 'daily_sale': {
        summary.totalSalesPoisha += entry.totalPoisha;
        summary.newSaleCashPoisha += entry.cashDeltaPoisha;
        summary.newSaleBakiPoisha += entry.bakiDeltaPoisha;
        summary.salesCount += 1;
        break;
      }
      case 'manual_baki': {
        summary.manualBakiPoisha += entry.bakiDeltaPoisha;
        break;
      }
      case 'baki_collection': {
        summary.oldBakiCollectedPoisha += entry.cashDeltaPoisha;
        summary.collectionsCount += 1;
        break;
      }
      case 'expense': {
        summary.totalExpensesPoisha += Math.abs(entry.cashDeltaPoisha);
        summary.expensesCount += 1;
        break;
      }
      default:
        break;
    }
  }

  summary.totalCashInPoisha = summary.newSaleCashPoisha + summary.oldBakiCollectedPoisha;
  summary.netCashFlowPoisha = summary.totalCashInPoisha - summary.totalExpensesPoisha;

  return summary;
}

export interface DailySeriesPoint {
  date: string;
  newSaleCashPoisha: Poisha;
  oldBakiCollectedPoisha: Poisha;
  expensesPoisha: Poisha;
  newBakiPoisha: Poisha;
}

export function computeDailySeries(
  ledgerEntries: LedgerEntry[],
  fromDate: string,
  toDate: string
): DailySeriesPoint[] {
  const map = new Map<string, DailySeriesPoint>();

  for (const entry of ledgerEntries) {
    if (entry.date < fromDate || entry.date > toDate) continue;
    if (entry.status === 'reversed') continue;
    if (
      entry.type !== 'daily_sale' &&
      entry.type !== 'baki_collection' &&
      entry.type !== 'expense' &&
      entry.type !== 'manual_baki'
    ) {
      continue;
    }

    const bucket = map.get(entry.date) ?? {
      date: entry.date,
      newSaleCashPoisha: 0,
      oldBakiCollectedPoisha: 0,
      expensesPoisha: 0,
      newBakiPoisha: 0,
    };

    if (entry.type === 'daily_sale') {
      bucket.newSaleCashPoisha += entry.cashDeltaPoisha;
      bucket.newBakiPoisha += entry.bakiDeltaPoisha;
    } else if (entry.type === 'baki_collection') {
      bucket.oldBakiCollectedPoisha += entry.cashDeltaPoisha;
    } else if (entry.type === 'expense') {
      bucket.expensesPoisha += Math.abs(entry.cashDeltaPoisha);
    } else if (entry.type === 'manual_baki') {
      bucket.newBakiPoisha += entry.bakiDeltaPoisha;
    }
    map.set(entry.date, bucket);
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function computeExpenseBreakdown(
  ledgerEntries: LedgerEntry[],
  fromDate?: string,
  toDate?: string
): Array<{ category: ExpenseCategory; totalPoisha: Poisha; count: number }> {
  const map = new Map<ExpenseCategory, { totalPoisha: Poisha; count: number }>();

  for (const entry of ledgerEntries) {
    if (entry.type !== 'expense' || entry.status === 'reversed') continue;
    if (fromDate && entry.date < fromDate) continue;
    if (toDate && entry.date > toDate) continue;

    const cat: ExpenseCategory = entry.expenseCategory ?? 'other';
    const curr = map.get(cat) ?? { totalPoisha: 0, count: 0 };
    curr.totalPoisha += Math.abs(entry.cashDeltaPoisha);
    curr.count += 1;
    map.set(cat, curr);
  }

  return Array.from(map.entries())
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.totalPoisha - a.totalPoisha);
}

/** Build running balance rows for a single customer statement */
export interface CustomerLedgerRow {
  entry: LedgerEntry;
  runningBakiPoisha: Poisha;
}

export function computeCustomerStatement(
  customerId: string,
  ledgerEntries: LedgerEntry[]
): CustomerLedgerRow[] {
  const relevant = ledgerEntries
    .filter((e) => e.customerId === customerId)
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.createdAt.localeCompare(b.createdAt);
    });

  let running = 0;
  return relevant.map((entry) => {
    running += entry.bakiDeltaPoisha;
    return { entry, runningBakiPoisha: running };
  });
}

/** Escape a CSV cell cleanly */
export function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
