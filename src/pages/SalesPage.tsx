import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Printer, RotateCcw, ShoppingBag, Zap } from 'lucide-react';
import type { LedgerEntry, PaymentMethod } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHOD_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { addDaysISO, formatDisplayDate, getMonthStartISO, getTodayISO } from '../utils/dates';
import { computePeriodSummary } from '../utils/ledgerMath';
import { parseTakaToPoisha, poishaToInputString } from '../utils/money';
import { QuickTallySales } from '../components/QuickTallySales';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

function makeSaleKey(): string {
  return `sale_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function SalesPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    customersWithBalances,
    ledgerEntries,
    fmtMoney,
    refreshData,
    showToast,
    navigate,
    routeIntent,
    clearRouteIntent,
  } = useApp();

  // New Sale Form State
  const [date, setDate] = useState(getTodayISO());
  const [saleMode, setSaleMode] = useState<'cash' | 'baki_split'>('cash');
  const [customerId, setCustomerId] = useState('');
  const [totalText, setTotalText] = useState('');
  const [paidNowText, setPaidNowText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeSaleKey);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Active Sales section: Quick Daily Tally vs Full Voucher & Baki
  const [activeSection, setActiveSection] = useState<'tally' | 'voucher'>('tally');

  // List filter
  const [periodFilter, setPeriodFilter] = useState<'today' | 'week' | 'month' | 'all'>('today');
  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  // Prefill from Smart Calculator or explicit tab intent
  useEffect(() => {
    if (routeIntent?.prefillAmountPoisha) {
      const str = poishaToInputString(routeIntent.prefillAmountPoisha);
      setActiveSection('voucher');
      setTotalText(str);
      setPaidNowText(str);
      clearRouteIntent();
    } else if (routeIntent?.salesTab) {
      setActiveSection(routeIntent.salesTab);
      clearRouteIntent();
    }
  }, [routeIntent, clearRouteIntent]);

  // Exact live integer poisha computation for split preview
  const parsedTotal = parseTakaToPoisha(totalText);
  const parsedPaid =
    saleMode === 'cash'
      ? parsedTotal
      : paidNowText.trim() === ''
      ? { ok: true as const, poisha: 0 }
      : parseTakaToPoisha(paidNowText);

  const previewBakiPoisha =
    parsedTotal.ok && parsedPaid.ok ? parsedTotal.poisha - parsedPaid.poisha : 0;

  const today = getTodayISO();
  const dateRange = useMemo(() => {
    if (periodFilter === 'today') return { from: today, to: today };
    if (periodFilter === 'week') return { from: addDaysISO(today, -6), to: today };
    if (periodFilter === 'month') return { from: getMonthStartISO(today), to: today };
    return { from: undefined, to: undefined };
  }, [periodFilter, today]);

  const periodSummary = useMemo(
    () => computePeriodSummary(ledgerEntries, dateRange.from, dateRange.to),
    [ledgerEntries, dateRange]
  );

  const salesEntries = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (e.type !== 'daily_sale') return false;
      if (dateRange.from && e.date < dateRange.from) return false;
      if (dateRange.to && e.date > dateRange.to) return false;
      return true;
    });
  }, [ledgerEntries, dateRange]);

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;

    const totalRes = parseTakaToPoisha(totalText);
    if (!totalRes.ok || totalRes.poisha <= 0) {
      setFormError(pick(lang, 'সঠিক মোট বিক্রির পরিমাণ লিখুন।', 'Enter a valid total sale amount.'));
      return;
    }

    let paidPoisha = totalRes.poisha;
    if (saleMode === 'baki_split') {
      if (paidNowText.trim() === '') {
        paidPoisha = 0;
      } else {
        const paidRes = parseTakaToPoisha(paidNowText);
        if (!paidRes.ok) {
          setFormError(
            pick(lang, 'নগদ জমার সঠিক পরিমাণ লিখুন।', 'Enter a valid cash paid amount.')
          );
          return;
        }
        paidPoisha = paidRes.poisha;
      }
    }

    if (paidPoisha > totalRes.poisha) {
      setFormError(
        pick(
          lang,
          'নগদ জমার পরিমাণ মোট বিক্রির চেয়ে বেশি হতে পারবে না।',
          'Cash paid now cannot exceed total sale amount.'
        )
      );
      return;
    }

    const bakiPoisha = totalRes.poisha - paidPoisha;
    if (bakiPoisha > 0 && !customerId) {
      setFormError(
        pick(
          lang,
          'বাকি থাকলে অবশ্যই একজন কাস্টমার নির্বাচন করুন।',
          'Please select a customer when the sale includes baki.'
        )
      );
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await db.recordSale({
        shopId: activeShop.id,
        date,
        customerId: customerId || undefined,
        totalPoisha: totalRes.poisha,
        paidNowPoisha: paidPoisha,
        paymentMethod,
        note: note.trim(),
        idempotencyKey,
      });
      await refreshData();
      showToast(
        pick(
          lang,
          `বিক্রি ${fmtMoney(totalRes.poisha)} সফলভাবে সংরক্ষিত হয়েছে।`,
          `Sale of ${fmtMoney(totalRes.poisha)} recorded.`
        )
      );
      setTotalText('');
      setPaidNowText('');
      setNote('');
      setIdempotencyKey(makeSaleKey());
    } catch (err) {
      setFormError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sales Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSection('tally')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeSection === 'tally'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Zap className="w-4 h-4" />
            {pick(lang, 'টুকাই বিক্রি (খুচরা টালি)', 'Quick Tally Sales')}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('voucher')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
              activeSection === 'voucher'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            {pick(lang, 'ভাউচার ও বাকি বিক্রি', 'Voucher & Baki Sales')}
          </button>
        </div>
      </div>

      {activeSection === 'tally' ? (
        <QuickTallySales />
      ) : (
        <>
          {/* Period Summary Strip — Separates New Sale Cash from New Sale Baki */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'নির্বাচিত সময়ের মোট বিক্রি', 'Total Sales (Period)')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 num">
            {fmtMoney(periodSummary.totalSalesPoisha)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'নতুন বিক্রির নগদ জমা', 'Cash from New Sales')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 num">
            {fmtMoney(periodSummary.newSaleCashPoisha)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {pick(lang, 'পুরানো বাকি আদায় এখানে যুক্ত নয়', 'Excludes old baki collections')}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'বিক্রি থেকে নতুন বাকি', 'New Baki from Sales')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-red-600 num">
            {fmtMoney(periodSummary.newSaleBakiPoisha)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* New Sale Form */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'নতুন বিক্রি লিখুন', 'Record Daily Sale')}
          </h2>

          {/* Sale Type Segmented Control */}
          <div className="mt-3 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setSaleMode('cash');
                setFormError('');
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                saleMode === 'cash'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {pick(lang, 'সম্পূর্ণ নগদ বিক্রি', 'Full Cash Sale')}
            </button>
            <button
              type="button"
              onClick={() => {
                setSaleMode('baki_split');
                setPaidNowText('');
                setFormError('');
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                saleMode === 'baki_split'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {pick(lang, 'বাকি / আংশিক নগদ', 'Baki / Partial Cash')}
            </button>
          </div>

          <form onSubmit={handleSaveSale} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'মোট বিক্রির পরিমাণ (টাকা) *', 'Total Sale Amount (BDT) *')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={totalText}
                onChange={(e) => {
                  setTotalText(e.target.value);
                  setIdempotencyKey(makeSaleKey());
                }}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-lg font-bold num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {saleMode === 'baki_split' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {pick(lang, 'কাস্টমার নির্বাচন করুন *', 'Select Customer *')}
                  </label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">
                      {pick(lang, '-- কাস্টমার বাছাই করুন --', '-- Select Customer --')}
                    </option>
                    {customersWithBalances.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({pick(lang, 'বর্তমান বাকি:', 'Due:')}{' '}
                        {fmtMoney(c.outstandingBakiPoisha)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {pick(
                      lang,
                      'এখন নগদ পাওয়া গেল (টাকা) — পুরোটা বাকি হলে ০ বা খালি রাখুন',
                      'Cash Paid Now (BDT) — Leave 0 for full baki'
                    )}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={paidNowText}
                    onChange={(e) => {
                      setPaidNowText(e.target.value);
                      setIdempotencyKey(makeSaleKey());
                    }}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base font-semibold num focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {parsedTotal.ok && parsedTotal.poisha > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        {pick(lang, 'নতুন বিক্রির নগদ:', 'New Sale Cash:')}
                      </span>
                      <strong className="text-emerald-700 num">
                        {fmtMoney(parsedPaid.ok ? parsedPaid.poisha : 0)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        {pick(lang, 'নতুন বাকি যুক্ত হবে:', 'New Baki Added:')}
                      </span>
                      <strong
                        className={`num ${
                          previewBakiPoisha < 0 ? 'text-amber-700' : 'text-red-600'
                        }`}
                      >
                        {fmtMoney(previewBakiPoisha)}
                      </strong>
                    </div>
                  </div>
                )}
              </>
            )}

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
                  {pick(lang, 'নগদ মাধ্যম', 'Payment Method')}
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

            {saleMode === 'cash' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {pick(lang, 'কাস্টমার (ঐচ্ছিক)', 'Customer (Optional)')}
                </label>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">{pick(lang, 'সাধারণ ক্রেতা (নগদ)', 'Walk-in Cash Customer')}</option>
                  {customersWithBalances.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'বিবরণ / নোট (ঐচ্ছিক)', 'Note (Optional)')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={pick(lang, 'যেমন: সকালের কাউন্টার বিক্রি', 'e.g., Morning counter sale')}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            {formError && <p className="text-sm text-red-600">{formError}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              {saving
                ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : pick(lang, 'বিক্রি সংরক্ষণ করুন', 'Save Sale')}
            </button>
          </form>
        </section>

        {/* Sales History Table */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'বিক্রির তালিকা', 'Sales History')}
            </h2>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['today', pick(lang, 'আজ', 'Today')],
                  ['week', pick(lang, '৭ দিন', '7 Days')],
                  ['month', pick(lang, 'এই মাস', 'This Month')],
                  ['all', pick(lang, 'সব', 'All')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriodFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    periodFilter === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {salesEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {pick(
                lang,
                'নির্বাচিত সময়ে কোনো বিক্রি এন্ট্রি নেই।',
                'No sales recorded in this period.'
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                    <th className="py-3 px-4">{pick(lang, 'কাস্টমার ও বিবরণ', 'Customer & Note')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'মোট বিক্রি', 'Total')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'নগদ / বাকি', 'Cash / Baki')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesEntries.map((entry) => {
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
                            {entry.customerNameSnapshot || pick(lang, 'সাধারণ ক্রেতা', 'Walk-in Cash')}
                          </div>
                          <div className="text-xs text-slate-500">
                            {entry.note || '—'}
                            {isReversed ? ` · ${pick(lang, 'বাতিলকৃত', 'Reversed')}` : ''}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-semibold num whitespace-nowrap ${
                            isReversed ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {fmtMoney(entry.totalPoisha)}
                        </td>
                        <td className="py-3 px-4 text-right text-xs whitespace-nowrap">
                          <div className="text-emerald-700 num">
                            {pick(lang, 'নগদ:', 'Cash:')} {fmtMoney(entry.cashDeltaPoisha)}
                          </div>
                          {entry.bakiDeltaPoisha > 0 && (
                            <div className="text-red-600 num">
                              {pick(lang, 'বাকি:', 'Baki:')} {fmtMoney(entry.bakiDeltaPoisha)}
                            </div>
                          )}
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
                              title={pick(lang, 'রসিদ প্রিন্ট', 'Print Receipt')}
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {!isReversed && (
                              <button
                                type="button"
                                onClick={() => setReversingEntry(entry)}
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                                title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse Sale')}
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
        </>
      )}
    </div>
  );
}
