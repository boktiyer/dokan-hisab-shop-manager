import React, { useMemo, useState } from 'react';
import { Download, Lock, Printer, RotateCcw } from 'lucide-react';
import type { LedgerEntry, LedgerEntryType } from '../types/accounting';
import { useApp } from '../context/AppContext';
import {
  EXPENSE_CATEGORY_LABELS,
  LEDGER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  pick,
} from '../i18n/translations';
import {
  addDaysISO,
  formatDisplayDate,
  getMonthStartISO,
  getPrevMonthRange,
  getTodayISO,
} from '../utils/dates';
import {
  computeDailySeries,
  computeExpenseBreakdown,
  computePeriodSummary,
  escapeCsvCell,
} from '../utils/ledgerMath';
import { poishaToInputString } from '../utils/money';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

export function ReportsPage() {
  const {
    lang,
    settings,
    activeShop,
    customersWithBalances,
    ledgerEntries,
    cashInHandPoisha,
    totalMarketBakiPoisha,
    canUsePro,
    fmtMoney,
    navigate,
  } = useApp();

  const hasProAnalytics = canUsePro('advanced_analytics');
  const today = getTodayISO();
  const [fromDate, setFromDate] = useState(addDaysISO(today, -14));
  const [toDate, setToDate] = useState(today);
  const [activeTab, setActiveTab] = useState<
    'overview' | 'ledger' | 'baki' | 'expenses' | 'pro_analytics'
  >('overview');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | LedgerEntryType>('all');
  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  const summary = useMemo(
    () => computePeriodSummary(ledgerEntries, fromDate, toDate),
    [ledgerEntries, fromDate, toDate]
  );

  const dailySeries = useMemo(
    () => computeDailySeries(ledgerEntries, fromDate, toDate),
    [ledgerEntries, fromDate, toDate]
  );

  const expenseBreakdown = useMemo(
    () => computeExpenseBreakdown(ledgerEntries, fromDate, toDate),
    [ledgerEntries, fromDate, toDate]
  );

  const filteredLedger = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (fromDate && e.date < fromDate) return false;
      if (toDate && e.date > toDate) return false;
      if (ledgerTypeFilter !== 'all' && e.type !== ledgerTypeFilter) return false;
      return true;
    });
  }, [ledgerEntries, fromDate, toDate, ledgerTypeFilter]);

  const bakiCustomers = useMemo(
    () =>
      customersWithBalances
        .filter((c) => c.outstandingBakiPoisha > 0)
        .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha),
    [customersWithBalances]
  );

  const setQuickRange = (preset: 'today' | '7d' | 'month' | 'prev_month' | 'all') => {
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === '7d') {
      setFromDate(addDaysISO(today, -6));
      setToDate(today);
    } else if (preset === 'month') {
      setFromDate(getMonthStartISO(today));
      setToDate(today);
    } else if (preset === 'prev_month') {
      const prev = getPrevMonthRange(today);
      setFromDate(prev.from);
      setToDate(prev.to);
    } else {
      setFromDate('2000-01-01');
      setToDate(today);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Voucher No',
      'Date',
      'Type',
      'Customer',
      'Total (BDT)',
      'Cash Delta (BDT)',
      'Baki Delta (BDT)',
      'Method',
      'Expense Category',
      'Status',
      'Note',
    ];
    const rows = filteredLedger.map((e) => [
      e.voucherNo,
      e.date,
      e.type,
      e.customerNameSnapshot ?? '',
      poishaToInputString(e.totalPoisha),
      (e.cashDeltaPoisha < 0 ? '-' : '') + poishaToInputString(e.cashDeltaPoisha),
      (e.bakiDeltaPoisha < 0 ? '-' : '') + poishaToInputString(e.bakiDeltaPoisha),
      e.paymentMethod ?? '',
      e.expenseCategory ?? '',
      e.status,
      e.note,
    ]);

    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dokan-hisab-ledger-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxBarValue = useMemo(() => {
    let max = 100;
    for (const pt of dailySeries) {
      const cashIn = pt.newSaleCashPoisha + pt.oldBakiCollectedPoisha;
      if (cashIn > max) max = cashIn;
      if (pt.expensesPoisha > max) max = pt.expensesPoisha;
    }
    return max;
  }, [dailySeries]);

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['today', pick(lang, 'আজ', 'Today')],
              ['7d', pick(lang, '৭ দিন', '7 Days')],
              ['month', pick(lang, 'এই মাস', 'This Month')],
              ['prev_month', pick(lang, 'গত মাস', 'Last Month')],
              ['all', pick(lang, 'সব সময়', 'All Time')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuickRange(key)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <span className="text-slate-400 text-sm">—</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {pick(lang, 'CSV ডাউনলোড', 'Export CSV')}
          </button>
          <button
            type="button"
            onClick={() =>
              navigate('printing', {
                printDocument: { kind: 'daily_closing', date: toDate },
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {pick(lang, 'প্রিন্ট / PDF', 'Print / PDF')}
          </button>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg">
        {(
          [
            ['overview', pick(lang, 'নগদ প্রবাহ ও বিশ্লেষণ', 'Cash Flow & Analytics')],
            ['ledger', pick(lang, 'সম্পূর্ণ খাতা (অডিট লগ)', 'Full Audit Ledger')],
            ['baki', pick(lang, 'বাকি রিপোর্ট', 'Baki Report')],
            ['expenses', pick(lang, 'খরচ রিপোর্ট', 'Expense Report')],
            ['pro_analytics', pick(lang, 'অ্যাডভান্সড অ্যানালিটিক্স', 'Advanced Analytics')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {key === 'pro_analytics' && !hasProAnalytics && <Lock className="w-3.5 h-3.5 text-slate-400" />}
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview & Honest Cash Flow */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                {pick(lang, 'নতুন বিক্রির নগদ', 'Cash from New Sales')}
              </div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-700 num">
                {fmtMoney(summary.newSaleCashPoisha)}
              </div>
              <div className="mt-1 text-xs text-slate-500 num">
                {pick(lang, 'মোট বিক্রি:', 'Total Sales:')} {fmtMoney(summary.totalSalesPoisha)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                {pick(lang, 'পুরানো বাকি আদায়', 'Old Baki Collected')}
              </div>
              <div className="mt-1.5 text-2xl font-bold text-blue-600 num">
                {fmtMoney(summary.oldBakiCollectedPoisha)}
              </div>
              <div className="mt-1 text-xs text-slate-500 num">
                {pick(lang, 'মোট নগদ জমা:', 'Total Cash In:')} {fmtMoney(summary.totalCashInPoisha)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                {pick(lang, 'মোট দোকানের খরচ', 'Total Expenses')}
              </div>
              <div className="mt-1.5 text-2xl font-bold text-red-600 num">
                {fmtMoney(summary.totalExpensesPoisha)}
              </div>
              <div className="mt-1 text-xs text-slate-500 num">
                {pick(lang, 'নতুন বাকি যোগ:', 'New Baki Added:')}{' '}
                {fmtMoney(summary.newSaleBakiPoisha + summary.manualBakiPoisha)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">
                {pick(lang, 'নিট নগদ প্রবাহ (লাভ নয়)', 'Net Cash Flow (Not Profit)')}
              </div>
              <div
                className={`mt-1.5 text-2xl font-bold num ${
                  summary.netCashFlowPoisha >= 0 ? 'text-slate-900' : 'text-red-600'
                }`}
              >
                {fmtMoney(summary.netCashFlowPoisha, { showSign: true })}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {pick(lang, 'হাতে নগদ:', 'Cash in Hand:')} {fmtMoney(cashInHandPoisha)}
              </div>
            </div>
          </div>

          {/* Crisp Offline SVG Bar Chart: Daily Cash In (New Sale + Old Baki) vs Expenses */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {pick(lang, 'দৈনিক নগদ জমা বনাম খরচ', 'Daily Cash Inflow vs. Expenses')}
                </h2>
                <p className="text-xs text-slate-500">
                  {activeShop?.name} · {formatDisplayDate(fromDate, lang, settings.useBanglaDigits)}{' '}
                  — {formatDisplayDate(toDate, lang, settings.useBanglaDigits)}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" />
                  {pick(lang, 'নতুন বিক্রির নগদ', 'New Sale Cash')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" />
                  {pick(lang, 'পুরানো বাকি আদায়', 'Old Baki Collected')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-red-500 inline-block" />
                  {pick(lang, 'খরচ', 'Expenses')}
                </span>
              </div>
            </div>

            {dailySeries.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                {pick(
                  lang,
                  'নির্বাচিত তারিখের মধ্যে কোনো লেনদেন নেই।',
                  'No transactions in this date range.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(dailySeries.length * 88, 560)} 230`}
                  className="w-full min-w-[520px] h-56"
                  role="img"
                  aria-label="Daily cash inflow vs expenses chart"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = 185 - frac * 155;
                    return (
                      <line
                        key={frac}
                        x1="12"
                        x2={Math.max(dailySeries.length * 88, 560) - 12}
                        y1={y}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {dailySeries.map((pt, idx) => {
                    const xCenter = idx * 88 + 44;
                    const saleH = Math.round((pt.newSaleCashPoisha / maxBarValue) * 155);
                    const colH = Math.round((pt.oldBakiCollectedPoisha / maxBarValue) * 155);
                    const expH = Math.round((pt.expensesPoisha / maxBarValue) * 155);
                    return (
                      <g key={pt.date}>
                        {/* Stacked Cash In Bar: New Sale Cash (bottom) + Old Baki Collected (top) */}
                        <rect
                          x={xCenter - 22}
                          y={185 - saleH}
                          width="20"
                          height={Math.max(saleH, pt.newSaleCashPoisha > 0 ? 2 : 0)}
                          fill="#2563EB"
                          rx="2"
                        />
                        <rect
                          x={xCenter - 22}
                          y={185 - saleH - colH}
                          width="20"
                          height={Math.max(colH, pt.oldBakiCollectedPoisha > 0 ? 2 : 0)}
                          fill="#16A34A"
                          rx="2"
                        />
                        {/* Expense Bar */}
                        <rect
                          x={xCenter + 2}
                          y={185 - expH}
                          width="20"
                          height={Math.max(expH, pt.expensesPoisha > 0 ? 2 : 0)}
                          fill="#EF4444"
                          rx="2"
                        />
                        <text
                          x={xCenter}
                          y="206"
                          textAnchor="middle"
                          fontSize="11"
                          fill="#64748B"
                        >
                          {pt.date.slice(5)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Full Auditable Ledger */}
      {activeTab === 'ledger' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'সম্পূর্ণ নিরীক্ষাযোগ্য লেনদেন খাতা', 'Full Auditable Transaction Ledger')}
              </h2>
              <p className="text-xs text-slate-500">
                {pick(
                  lang,
                  'কোনো এন্ট্রি মুছে ফেলা হয় না—বাতিলকৃত এন্ট্রির বিপরীতে সমন্বয় ভাউচার থাকে।',
                  'No entry is silently deleted—reversed transactions always keep an offsetting reversal voucher.'
                )}
              </p>
            </div>

            <select
              value={ledgerTypeFilter}
              onChange={(e) => setLedgerTypeFilter(e.target.value as 'all' | LedgerEntryType)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="all">{pick(lang, 'সব ধরনের এন্ট্রি', 'All Entry Types')}</option>
              {(Object.keys(LEDGER_TYPE_LABELS) as LedgerEntryType[]).map((t) => (
                <option key={t} value={t}>
                  {LEDGER_TYPE_LABELS[t][lang]}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                  <th className="py-3 px-4">{pick(lang, 'ধরন ও বিবরণ', 'Type & Details')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'নগদ প্রভাব', 'Cash Impact')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'বাকি প্রভাব', 'Baki Impact')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLedger.map((entry) => {
                  const isReversed = entry.status === 'reversed';
                  const canReverse = entry.status === 'posted' && entry.type !== 'reversal';
                  return (
                    <tr key={entry.id} className={isReversed ? 'opacity-60 bg-slate-50/40' : ''}>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs num-mono font-semibold text-slate-800">
                          {entry.voucherNo}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDisplayDate(entry.date, lang, settings.useBanglaDigits)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {LEDGER_TYPE_LABELS[entry.type][lang]}
                          {entry.customerNameSnapshot ? ` · ${entry.customerNameSnapshot}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {entry.paymentMethod
                            ? `${PAYMENT_METHOD_LABELS[entry.paymentMethod][lang]} · `
                            : ''}
                          {entry.note || '—'}
                          {isReversed ? ` · ${pick(lang, 'বাতিল (সমন্বয়কৃত)', 'Reversed')}` : ''}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right num font-medium whitespace-nowrap ${
                          entry.cashDeltaPoisha > 0
                            ? 'text-emerald-700'
                            : entry.cashDeltaPoisha < 0
                            ? 'text-red-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {entry.cashDeltaPoisha !== 0
                          ? fmtMoney(entry.cashDeltaPoisha, { showSign: true })
                          : '—'}
                      </td>
                      <td
                        className={`py-3 px-4 text-right num font-medium whitespace-nowrap ${
                          entry.bakiDeltaPoisha > 0
                            ? 'text-red-600'
                            : entry.bakiDeltaPoisha < 0
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {entry.bakiDeltaPoisha !== 0
                          ? fmtMoney(entry.bakiDeltaPoisha, { showSign: true })
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              navigate('printing', {
                                printDocument: { kind: 'voucher', entryId: entry.id },
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded-md"
                            title={pick(lang, 'প্রিন্ট', 'Print')}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canReverse && (
                            <button
                              type="button"
                              onClick={() => setReversingEntry(entry)}
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                              title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse')}
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: Baki Report */}
      {activeTab === 'baki' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'মোট বকেয়া রিপোর্ট', 'Outstanding Baki Summary')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(lang, 'সর্বমোট বাজারে বাকি:', 'Total Market Baki:')}{' '}
                <strong className="text-red-600 num">{fmtMoney(totalMarketBakiPoisha)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('printing', { printDocument: { kind: 'baki_directory' } })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              {pick(lang, 'বাকি রিপোর্ট প্রিন্ট', 'Print Baki Report')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{pick(lang, 'কাস্টমার', 'Customer')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'মোট বাকি দেওয়া', 'Total Billed')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'মোট আদায়', 'Total Collected')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'বর্তমান বকেয়া', 'Current Due')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bakiCustomers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      <div className="text-xs text-slate-500 num-mono">{c.phone || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-right num text-slate-700">
                      {fmtMoney(c.totalBakiGivenPoisha)}
                    </td>
                    <td className="py-3 px-4 text-right num text-emerald-700">
                      {fmtMoney(c.totalCollectedPoisha)}
                    </td>
                    <td className="py-3 px-4 text-right num font-bold text-red-600">
                      {fmtMoney(c.outstandingBakiPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: Expense Report */}
      {activeTab === 'expenses' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'খাত অনুযায়ী খরচের রিপোর্ট', 'Expense Report by Category')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(lang, 'মোট খরচ:', 'Total Expenses:')}{' '}
                <strong className="text-red-600 num">{fmtMoney(summary.totalExpensesPoisha)}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate('printing', {
                  printDocument: { kind: 'expense_report', fromDate, toDate },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              {pick(lang, 'খরচ রিপোর্ট প্রিন্ট', 'Print Expense Report')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{pick(lang, 'খরচের খাত', 'Category')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'এন্ট্রি সংখ্যা', 'Entries')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'মোট পরিমাণ', 'Total')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenseBreakdown.map((b) => (
                  <tr key={b.category}>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {EXPENSE_CATEGORY_LABELS[b.category][lang]}
                    </td>
                    <td className="py-3 px-4 text-right num text-slate-600">{b.count}</td>
                    <td className="py-3 px-4 text-right num font-bold text-red-600">
                      {fmtMoney(b.totalPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: Pro Advanced Analytics */}
      {activeTab === 'pro_analytics' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          {!hasProAnalytics ? (
            <div className="max-w-xl mx-auto text-center py-8 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                {pick(
                  lang,
                  'অ্যাডভান্সড অ্যানালিটিক্স — প্রো মডিউল',
                  'Advanced Analytics — Pro Module'
                )}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {pick(
                  lang,
                  'বকেয়া আদায়ের গতিবেগ, ৩০+ দিনের পুরানো বকেয়া তালিকা এবং ক্রেডিট লিমিট ঝুঁকি বিশ্লেষণ ভবিষ্যতের প্রো লাইসেন্সে পাওয়া যাবে। আপনার সকল মৌলিক রিপোর্ট ও খাতা চিরকাল ফ্রি থাকবে।',
                  'Collection efficiency trends, 30+ day baki aging analysis, and credit-limit risk dashboards are part of the optional Pro upgrade. All basic reports and audit ledgers remain free forever.'
                )}
              </p>
              <button
                type="button"
                onClick={() => navigate('license')}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                {pick(lang, 'ফ্রি ও প্রো লাইসেন্স দেখুন', 'View Free & Pro License')}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-slate-900">
                {pick(
                  lang,
                  'অ্যাডভান্সড বকেয়া ঝুঁকি ও আদায় বিশ্লেষণ (প্রো — ফ্রি)',
                  'Advanced Baki Risk & Collection Analytics (Pro — Free)'
                )}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    {pick(lang, 'নগদ বিক্রির অনুপাত', 'Cash Sale Ratio')}
                  </div>
                  <div className="text-2xl font-bold text-slate-900 num mt-1">
                    {summary.totalSalesPoisha > 0
                      ? `${Math.round((summary.newSaleCashPoisha / summary.totalSalesPoisha) * 100)}%`
                      : '—'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    {pick(lang, 'সীমা অতিক্রমকারী কাস্টমার', 'Customers Over Credit Limit')}
                  </div>
                  <div className="text-2xl font-bold text-amber-700 num mt-1">
                    {
                      bakiCustomers.filter(
                        (c) =>
                          c.creditLimitPoisha !== undefined &&
                          c.creditLimitPoisha > 0 &&
                          c.outstandingBakiPoisha > c.creditLimitPoisha
                      ).length
                    }
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500">
                    {pick(lang, 'গড় কাস্টমার বকেয়া', 'Average Customer Baki')}
                  </div>
                  <div className="text-2xl font-bold text-slate-900 num mt-1">
                    {bakiCustomers.length > 0
                      ? fmtMoney(Math.round(totalMarketBakiPoisha / bakiCustomers.length))
                      : fmtMoney(0)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <ReverseEntryModal entry={reversingEntry} onClose={() => setReversingEntry(null)} />
    </div>
  );
}
