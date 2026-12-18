import React, { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  HandCoins,
  MessageSquareText,
  Printer,
  Receipt,
  ShoppingBag,
  UserPlus,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LEDGER_TYPE_LABELS, pick } from '../i18n/translations';
import { formatDisplayDate, getTodayISO } from '../utils/dates';
import { computePeriodSummary } from '../utils/ledgerMath';
import { formatCount } from '../utils/money';
import { loadShopTallyItems, summarizeTallyForDate } from '../utils/tallyStorage';

export function DashboardPage() {
  const {
    lang,
    settings,
    activeShop,
    customersWithBalances,
    ledgerEntries,
    cashInHandPoisha,
    totalMarketBakiPoisha,
    fmtMoney,
    navigate,
  } = useApp();

  const today = getTodayISO();

  const todaySummary = useMemo(
    () => computePeriodSummary(ledgerEntries, today, today),
    [ledgerEntries, today]
  );

  const todayTally = useMemo(() => {
    if (!activeShop) return null;
    const items = loadShopTallyItems(activeShop.id);
    return summarizeTallyForDate(items, today);
  }, [activeShop, today, ledgerEntries.length]);

  const topBakiCustomers = useMemo(
    () =>
      customersWithBalances
        .filter((c) => c.outstandingBakiPoisha > 0)
        .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha)
        .slice(0, 6),
    [customersWithBalances]
  );

  const bakiCustomerCount = useMemo(
    () => customersWithBalances.filter((c) => c.outstandingBakiPoisha > 0).length,
    [customersWithBalances]
  );

  const recentEntries = useMemo(() => ledgerEntries.slice(0, 10), [ledgerEntries]);

  return (
    <div className="space-y-6">
      {/* Date & Quick Actions Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {formatDisplayDate(today, lang, settings.useBanglaDigits)}
            {activeShop?.address ? ` · ${activeShop.address}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('sales', { salesTab: 'tally' })}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Zap className="w-4 h-4" />
            {pick(lang, 'ছোট ছোট বিক্রি', 'Quick Tally')}
          </button>
          <button
            type="button"
            onClick={() => navigate('sales', { salesTab: 'voucher' })}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 text-blue-600" />
            {pick(lang, 'নতুন বিক্রি', 'Record Sale')}
          </button>
          <button
            type="button"
            onClick={() => navigate('collections')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <HandCoins className="w-4 h-4 text-emerald-700" />
            {pick(lang, 'বাকি আদায়', 'Collect Baki')}
          </button>
          <button
            type="button"
            onClick={() => navigate('expenses')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Receipt className="w-4 h-4 text-slate-600" />
            {pick(lang, 'খরচ লিখুন', 'Add Expense')}
          </button>
          <button
            type="button"
            onClick={() => navigate('customers')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 text-slate-600" />
            {pick(lang, 'কাস্টমার যোগ', 'Add Customer')}
          </button>
        </div>
      </div>

      {/* Primary Financial Summary Grid — Strict separation of New Sale Cash vs Old Baki Collected, Zero Fake Profit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1. Today's New Sales (Separated Cash vs Baki) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">
            {pick(lang, 'আজকের মোট বিক্রি', "Today's Total Sales")}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 num">
            {fmtMoney(todaySummary.totalSalesPoisha)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 gap-2">
            <span>
              {pick(lang, 'নতুন বিক্রির নগদ:', 'New Sale Cash:')}{' '}
              <strong className="text-emerald-700 num">
                {fmtMoney(todaySummary.newSaleCashPoisha)}
              </strong>
            </span>
            <span>
              {pick(lang, 'নতুন বাকি:', 'New Baki:')}{' '}
              <strong className="text-red-600 num">
                {fmtMoney(todaySummary.newSaleBakiPoisha)}
              </strong>
            </span>
          </div>
          {todayTally && todayTally.unpostedCount > 0 && (
            <button
              type="button"
              onClick={() => navigate('sales', { salesTab: 'tally' })}
              className="mt-2.5 w-full text-left px-3 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs text-blue-800 font-medium flex items-center justify-between gap-2 transition-colors"
            >
              <span>
                {pick(lang, 'ছোট ছোট বিক্রিতে আছে:', 'In Quick Tally:')}{' '}
                <strong className="num">
                  {formatCount(todayTally.unpostedCount, lang, settings.useBanglaDigits)}
                </strong>
                {pick(lang, 'টি বিক্রি', ' sales')} (
                <strong className="num">{fmtMoney(todayTally.unpostedPoisha)}</strong>)
              </span>
              <span className="shrink-0 font-semibold">{pick(lang, 'দেখুন →', 'View →')}</span>
            </button>
          )}
        </div>

        {/* 2. Old Baki Collected Today (Strictly separated) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">
            {pick(lang, 'আজকের পুরানো বাকি আদায়', "Today's Old Baki Collected")}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-emerald-700 num">
            {fmtMoney(todaySummary.oldBakiCollectedPoisha)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {pick(lang, 'মোট নগদ জমা (বিক্রি + আদায়):', 'Total Cash In (Sales + Old Baki):')}
            </span>
            <strong className="text-slate-900 num">{fmtMoney(todaySummary.totalCashInPoisha)}</strong>
          </div>
        </div>

        {/* 3. Today's Expenses */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">
            {pick(lang, 'আজকের দোকানের খরচ', "Today's Expenses")}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-red-600 num">
            {fmtMoney(todaySummary.totalExpensesPoisha)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>{pick(lang, 'আজকের নিট নগদ প্রবাহ:', "Today's Net Cash Flow:")}</span>
            <strong
              className={`num ${
                todaySummary.netCashFlowPoisha >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {fmtMoney(todaySummary.netCashFlowPoisha, { showSign: true })}
            </strong>
          </div>
        </div>

        {/* 4. Total Outstanding Market Baki */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">
            {pick(lang, 'বাজারে মোট বকেয়া (বাকি)', 'Total Outstanding Baki')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-red-600 num">
            {fmtMoney(totalMarketBakiPoisha)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {pick(lang, 'বাকি আছে:', 'Customers with due:')}{' '}
              <strong className="text-slate-900 num">
                {formatCount(bakiCustomerCount, lang, settings.useBanglaDigits)}{' '}
                {pick(lang, 'জন', '')}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => navigate('baki')}
              className="text-blue-600 hover:underline font-medium inline-flex items-center gap-1"
            >
              {pick(lang, 'বাকি খাতা', 'View Baki')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 5. Current Cash in Hand (Includes Opening Balance) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">
            {pick(lang, 'বর্তমান হাতে নগদ (সর্বমোট)', 'Estimated Cash in Hand')}
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-blue-600 num">
            {fmtMoney(cashInHandPoisha)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
            {pick(
              lang,
              'প্রারম্ভিক নগদ + সকল নগদ আদায় − সকল খরচ',
              'Opening Cash + All Cash In − All Expenses'
            )}
          </div>
        </div>

        {/* 6. Honest Accounting Note & Quick Daily Print */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {pick(lang, 'দৈনিক হিসাব ক্লোজিং', 'Daily Closing Summary')}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              {pick(
                lang,
                'এই অ্যাপে ক্রয়মূল্য বা স্টক হিসাব নেই—তাই কাল্পনিক লাভ দেখানো হয় না। কেবল প্রকৃত নগদ প্রবাহ ও বাকি হিসাব দেখানো হয়।',
                'Purchase costs and inventory are not tracked—only real cash flow and auditable baki balances are shown, never estimated profit.'
              )}
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                navigate('printing', {
                  printDocument: { kind: 'daily_closing', date: today },
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
            >
              <Printer className="w-3.5 h-3.5" />
              {pick(lang, 'আজকের রিপোর্ট প্রিন্ট করুন', "Print Today's Report")}
            </button>
            <button
              type="button"
              onClick={() => navigate('reports')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {pick(lang, 'সম্পূর্ণ খাতা', 'Full Ledger')}
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Recent Auditable Transactions + Top Baki Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Ledger Transactions */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'সাম্প্রতিক লেনদেন (খাতা)', 'Recent Ledger Transactions')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(
                  lang,
                  'সর্বশেষ ১০টি নিরীক্ষাযোগ্য ভাউচার এন্ট্রি',
                  'Latest 10 auditable voucher entries'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('reports')}
              className="text-sm font-medium text-blue-600 hover:underline whitespace-nowrap"
            >
              {pick(lang, 'সব দেখুন', 'View All')}
            </button>
          </div>

          {recentEntries.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {pick(lang, 'এখনো কোনো লেনদেন যোগ করা হয়নি।', 'No transactions recorded yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                    <th className="py-3 px-4">{pick(lang, 'বিবরণ', 'Details')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'পরিমাণ', 'Amount')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'রসিদ', 'Receipt')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentEntries.map((entry) => {
                    const isReversed = entry.status === 'reversed';
                    return (
                      <tr
                        key={entry.id}
                        className={`hover:bg-slate-50/80 ${isReversed ? 'opacity-60' : ''}`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium num-mono text-xs text-slate-800">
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
                          <div className="text-xs text-slate-500 truncate max-w-[260px]">
                            {isReversed
                              ? pick(lang, 'বাতিল (সমন্বয়কৃত)', 'Reversed')
                              : entry.note || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div
                            className={`font-semibold num ${
                              isReversed
                                ? 'line-through text-slate-400'
                                : entry.type === 'expense'
                                ? 'text-red-600'
                                : entry.type === 'baki_collection'
                                ? 'text-emerald-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {fmtMoney(entry.totalPoisha)}
                          </div>
                          {entry.type === 'daily_sale' && entry.bakiDeltaPoisha > 0 && !isReversed && (
                            <div className="text-xs text-red-600 num">
                              {pick(lang, 'বাকি:', 'Baki:')} {fmtMoney(entry.bakiDeltaPoisha)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              navigate('printing', {
                                printDocument: { kind: 'voucher', entryId: entry.id },
                              })
                            }
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                            title={pick(lang, 'ভাউচার প্রিন্ট করুন', 'Print Voucher')}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Top Outstanding Baki Customers */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'সর্বোচ্চ বকেয়া কাস্টমার', 'Top Baki Customers')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(lang, 'দ্রুত আদায় বা রিমাইন্ডার পাঠান', 'Quick collection or reminder prep')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('baki')}
              className="text-sm font-medium text-blue-600 hover:underline whitespace-nowrap"
            >
              {pick(lang, 'বাকি তালিকা', 'All Baki')}
            </button>
          </div>

          {topBakiCustomers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              {pick(lang, 'বর্তমানে কোনো কাস্টমারের বকেয়া নেই।', 'No customers have outstanding baki.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {topBakiCustomers.map((c) => (
                <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate('customers', { customerId: c.id })}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-600 truncate block text-left"
                    >
                      {c.name}
                    </button>
                    <div className="text-xs text-slate-500 truncate">
                      {c.phone || pick(lang, 'ফোন নেই', 'No phone')}
                      {c.lastActivityDate
                        ? ` · ${formatDisplayDate(c.lastActivityDate, lang, settings.useBanglaDigits)}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right mr-1">
                      <div className="text-sm font-bold text-red-600 num">
                        {fmtMoney(c.outstandingBakiPoisha)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('collections', { customerId: c.id })}
                      className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
                    >
                      {pick(lang, 'আদায়', 'Collect')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('whatsapp', { customerId: c.id })}
                      className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                      title={pick(lang, 'হোয়াটসঅ্যাপ রিমাইন্ডার', 'WhatsApp Reminder')}
                    >
                      <MessageSquareText className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
