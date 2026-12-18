import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Printer, RotateCcw } from 'lucide-react';
import type { ExpenseCategory, LedgerEntry, PaymentMethod } from '../types/accounting';
import { useApp } from '../context/AppContext';
import {
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  pick,
  translateErrorCode,
} from '../i18n/translations';
import { formatDisplayDate, getMonthStartISO, getTodayISO } from '../utils/dates';
import { computeExpenseBreakdown, computePeriodSummary } from '../utils/ledgerMath';
import { parseTakaToPoisha, poishaToInputString } from '../utils/money';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

function makeExpKey(): string {
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

const CATEGORIES: ExpenseCategory[] = [
  'tea_snacks',
  'transport',
  'electricity',
  'rent',
  'salary',
  'maintenance',
  'other',
];

export function ExpensesPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    ledgerEntries,
    fmtMoney,
    refreshData,
    showToast,
    navigate,
    routeIntent,
    clearRouteIntent,
  } = useApp();

  const [category, setCategory] = useState<ExpenseCategory>('tea_snacks');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeExpKey);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [period, setPeriod] = useState<'today' | 'month' | 'all'>('month');
  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  useEffect(() => {
    if (routeIntent?.prefillAmountPoisha) {
      setAmountText(poishaToInputString(routeIntent.prefillAmountPoisha));
      clearRouteIntent();
    }
  }, [routeIntent, clearRouteIntent]);

  const today = getTodayISO();
  const range = useMemo(() => {
    if (period === 'today') return { from: today, to: today };
    if (period === 'month') return { from: getMonthStartISO(today), to: today };
    return { from: undefined, to: undefined };
  }, [period, today]);

  const summary = useMemo(
    () => computePeriodSummary(ledgerEntries, range.from, range.to),
    [ledgerEntries, range]
  );

  const breakdown = useMemo(
    () => computeExpenseBreakdown(ledgerEntries, range.from, range.to),
    [ledgerEntries, range]
  );

  const expenseEntries = useMemo(
    () =>
      ledgerEntries.filter((e) => {
        if (e.type !== 'expense') return false;
        if (range.from && e.date < range.from) return false;
        if (range.to && e.date > range.to) return false;
        return true;
      }),
    [ledgerEntries, range]
  );

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    const parsed = parseTakaToPoisha(amountText);
    if (!parsed.ok || parsed.poisha <= 0) {
      setError(pick(lang, 'সঠিক খরচের পরিমাণ লিখুন।', 'Enter a valid expense amount.'));
      return;
    }

    setSaving(true);
    setError('');
    try {
      await db.recordExpense({
        shopId: activeShop.id,
        date,
        category,
        amountPoisha: parsed.poisha,
        paymentMethod,
        note: note.trim(),
        idempotencyKey,
      });
      await refreshData();
      showToast(
        pick(
          lang,
          `${fmtMoney(parsed.poisha)} খরচ সংরক্ষণ করা হয়েছে।`,
          `Expense of ${fmtMoney(parsed.poisha)} recorded.`
        )
      );
      setAmountText('');
      setNote('');
      setIdempotencyKey(makeExpKey());
    } catch (err) {
      setError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Summary & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'নির্বাচিত সময়ের মোট খরচ', 'Total Expenses (Period)')}
            </div>
            <div className="mt-2 text-3xl font-bold text-red-600 num">
              {fmtMoney(summary.totalExpensesPoisha)}
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['today', pick(lang, 'আজ', 'Today')],
                  ['month', pick(lang, 'এই মাস', 'Month')],
                  ['all', pick(lang, 'সব', 'All')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriod(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    period === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                navigate('printing', {
                  printDocument: {
                    kind: 'expense_report',
                    fromDate: range.from ?? '2000-01-01',
                    toDate: range.to ?? today,
                  },
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              <Printer className="w-3.5 h-3.5" />
              {pick(lang, 'প্রিন্ট', 'Print')}
            </button>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-semibold text-slate-900 mb-3">
            {pick(lang, 'খাত অনুযায়ী খরচ', 'Expense Breakdown by Category')}
          </div>
          {breakdown.length === 0 ? (
            <p className="text-sm text-slate-500">
              {pick(lang, 'এই সময়ে কোনো খরচ নেই।', 'No expenses in selected period.')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {breakdown.map((b) => {
                const pct =
                  summary.totalExpensesPoisha > 0
                    ? Math.round((b.totalPoisha / summary.totalExpensesPoisha) * 100)
                    : 0;
                return (
                  <div key={b.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {EXPENSE_CATEGORY_LABELS[b.category][lang]}
                      </span>
                      <span className="font-semibold text-slate-900 num">
                        {fmtMoney(b.totalPoisha)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.max(pct, 3)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Form + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            {pick(lang, 'নতুন খরচ লিখুন', 'Add Shop Expense')}
          </h2>

          <form onSubmit={handleAddExpense} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'খরচের খাত *', 'Expense Category *')}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat][lang]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'খরচের পরিমাণ (টাকা) *', 'Amount (BDT) *')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setIdempotencyKey(makeExpKey());
                }}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-lg font-bold num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {pick(lang, 'তারিখ', 'Date')}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {pick(lang, 'পরিশোধের মাধ্যম', 'Paid Via')}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m][lang]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'বিবরণ / নোট', 'Description / Note')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={pick(lang, 'যেমন: বিদ্যুৎ বিল বা চা-নাস্তা', 'e.g., Monthly power bill')}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              {saving
                ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : pick(lang, 'খরচ সংরক্ষণ করুন', 'Save Expense')}
            </button>
          </form>
        </section>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'খরচের তালিকা', 'Expense Entries')}
            </h2>
          </div>

          {expenseEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {pick(lang, 'নির্বাচিত সময়ে কোনো খরচ নেই।', 'No expenses found for this period.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                    <th className="py-3 px-4">{pick(lang, 'খাত ও বিবরণ', 'Category & Note')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'পরিমাণ', 'Amount')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenseEntries.map((entry) => {
                    const isReversed = entry.status === 'reversed';
                    return (
                      <tr key={entry.id} className={isReversed ? 'opacity-60' : 'hover:bg-slate-50/70'}>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-xs num-mono font-medium text-slate-800">
                            {entry.voucherNo}
                          </div>
                          <div className="text-xs text-slate-500">
                            {formatDisplayDate(entry.date, lang, settings.useBanglaDigits)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {entry.expenseCategory
                              ? EXPENSE_CATEGORY_LABELS[entry.expenseCategory][lang]
                              : '—'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {entry.note || '—'}
                            {isReversed ? ` · ${pick(lang, 'বাতিলকৃত', 'Reversed')}` : ''}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-semibold num whitespace-nowrap ${
                            isReversed ? 'line-through text-slate-400' : 'text-red-600'
                          }`}
                        >
                          {fmtMoney(entry.totalPoisha)}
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
                              title={pick(lang, 'ভাউচার প্রিন্ট', 'Print Voucher')}
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {!isReversed && (
                              <button
                                type="button"
                                onClick={() => setReversingEntry(entry)}
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                                title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse Expense')}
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
          )}
        </section>
      </div>

      <ReverseEntryModal entry={reversingEntry} onClose={() => setReversingEntry(null)} />
    </div>
  );
}
