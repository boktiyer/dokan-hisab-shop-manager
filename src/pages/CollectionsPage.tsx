import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, HandCoins, Printer, RotateCcw } from 'lucide-react';
import type { LedgerEntry, PaymentMethod } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHOD_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate, getTodayISO } from '../utils/dates';
import { computePeriodSummary } from '../utils/ledgerMath';
import { parseTakaToPoisha, poishaToInputString } from '../utils/money';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

function makeCollectionKey(): string {
  return `col_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function CollectionsPage() {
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

  const [customerId, setCustomerId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeCollectionKey);
  const [error, setError] = useState('');
  const [recentDupWarning, setRecentDupWarning] = useState(false);
  const [saving, setSaving] = useState(false);

  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  useEffect(() => {
    if (routeIntent?.customerId) {
      setCustomerId(routeIntent.customerId);
      setRecentDupWarning(false);
      setIdempotencyKey(makeCollectionKey());
      clearRouteIntent();
    }
  }, [routeIntent, clearRouteIntent]);

  const customersWithDue = useMemo(
    () =>
      customersWithBalances
        .filter((c) => c.outstandingBakiPoisha > 0)
        .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha),
    [customersWithBalances]
  );

  const selectedCustomer = useMemo(
    () => customersWithBalances.find((c) => c.id === customerId) ?? null,
    [customersWithBalances, customerId]
  );

  const today = getTodayISO();
  const todaySummary = useMemo(
    () => computePeriodSummary(ledgerEntries, today, today),
    [ledgerEntries, today]
  );
  const allTimeSummary = useMemo(() => computePeriodSummary(ledgerEntries), [ledgerEntries]);

  const collectionEntries = useMemo(
    () => ledgerEntries.filter((e) => e.type === 'baki_collection'),
    [ledgerEntries]
  );

  const submitCollection = async (allowRecentDuplicate: boolean) => {
    if (!activeShop) return;
    if (!customerId) {
      setError(pick(lang, 'একজন বকেয়া কাস্টমার নির্বাচন করুন।', 'Select a customer with baki due.'));
      return;
    }
    const parsed = parseTakaToPoisha(amountText);
    if (!parsed.ok || parsed.poisha <= 0) {
      setError(pick(lang, 'সঠিক আদায়ের পরিমাণ লিখুন।', 'Enter a valid collection amount.'));
      return;
    }
    if (selectedCustomer && parsed.poisha > selectedCustomer.outstandingBakiPoisha) {
      setError(
        pick(
          lang,
          `আদায়ের পরিমাণ বর্তমান বকেয়া (${fmtMoney(
            selectedCustomer.outstandingBakiPoisha
          )})-এর বেশি হতে পারবে না।`,
          `Amount cannot exceed outstanding baki (${fmtMoney(
            selectedCustomer.outstandingBakiPoisha
          )}).`
        )
      );
      return;
    }

    setSaving(true);
    setError('');
    try {
      await db.recordBakiCollection({
        shopId: activeShop.id,
        customerId,
        date,
        amountPoisha: parsed.poisha,
        paymentMethod,
        note: note.trim(),
        idempotencyKey,
        allowRecentDuplicate,
      });
      await refreshData();
      showToast(
        pick(
          lang,
          `${selectedCustomer?.name ?? ''} থেকে ${fmtMoney(parsed.poisha)} পুরানো বাকি আদায় হয়েছে।`,
          `Collected ${fmtMoney(parsed.poisha)} old baki from ${selectedCustomer?.name ?? ''}.`
        )
      );
      setAmountText('');
      setNote('');
      setRecentDupWarning(false);
      setIdempotencyKey(makeCollectionKey());
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNKNOWN';
      if (code === 'RECENT_DUPLICATE_PAYMENT') {
        setRecentDupWarning(true);
        setError('');
      } else {
        setError(translateErrorCode(code, lang));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCollection(false);
  };

  const parsedPreview = parseTakaToPoisha(amountText);
  const remainingAfterCollection =
    selectedCustomer && parsedPreview.ok
      ? selectedCustomer.outstandingBakiPoisha - parsedPreview.poisha
      : null;

  return (
    <div className="space-y-6">
      {/* Clear Separation Banner + Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'আজকের পুরানো বাকি আদায়', "Today's Old Baki Collected")}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 num">
            {fmtMoney(todaySummary.oldBakiCollectedPoisha)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {pick(
              lang,
              'নতুন বিক্রির নগদ থেকে সম্পূর্ণ আলাদাভাবে হিসাব করা হয়',
              'Tracked strictly separate from new daily sale cash'
            )}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'সর্বমোট পুরানো বাকি আদায়', 'All-Time Old Baki Collected')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 num">
            {fmtMoney(allTimeSummary.oldBakiCollectedPoisha)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Payment Collection Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'পুরানো বাকি আদায় গ্রহণ', 'Collect Old Baki Payment')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {pick(
              lang,
              'ডুপ্লিকেট পেমেন্ট স্বয়ংক্রিয়ভাবে প্রতিরোধ করা হয়।',
              'Built-in duplicate payment protection prevents accidental double entry.'
            )}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'বকেয়া কাস্টমার নির্বাচন করুন *', 'Select Customer *')}
              </label>
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setAmountText('');
                  setRecentDupWarning(false);
                  setError('');
                  setIdempotencyKey(makeCollectionKey());
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              >
                <option value="">
                  {pick(lang, '-- কাস্টমার বাছাই করুন --', '-- Choose Customer --')}
                </option>
                {customersWithDue.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {pick(lang, 'বাকি:', 'Due:')} {fmtMoney(c.outstandingBakiPoisha)}
                  </option>
                ))}
              </select>
            </div>

            {selectedCustomer && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    {pick(lang, 'বর্তমান বকেয়া বাকি', 'Current Outstanding Baki')}
                  </div>
                  <div className="text-lg font-bold text-red-600 num">
                    {fmtMoney(selectedCustomer.outstandingBakiPoisha)}
                  </div>
                </div>
                {selectedCustomer.outstandingBakiPoisha > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountText(poishaToInputString(selectedCustomer.outstandingBakiPoisha));
                      setRecentDupWarning(false);
                      setIdempotencyKey(makeCollectionKey());
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                  >
                    {pick(lang, 'সম্পূর্ণ বাকি বসান', 'Fill Full Due')}
                  </button>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'আদায়ের পরিমাণ (টাকা) *', 'Amount Collected (BDT) *')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setRecentDupWarning(false);
                  setIdempotencyKey(makeCollectionKey());
                }}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-lg font-bold num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              {remainingAfterCollection !== null && remainingAfterCollection >= 0 && (
                <div className="mt-1.5 text-xs text-slate-600">
                  {pick(lang, 'আদায়ের পর অবশিষ্ট বাকি:', 'Remaining baki after payment:')}{' '}
                  <strong className="num text-slate-900">
                    {fmtMoney(remainingAfterCollection)}
                  </strong>
                </div>
              )}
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
                  {pick(lang, 'পেমেন্ট মাধ্যম', 'Method')}
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    setPaymentMethod(e.target.value as PaymentMethod);
                    setRecentDupWarning(false);
                  }}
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
                {pick(lang, 'নোট / ট্রানজেকশন আইডি (ঐচ্ছিক)', 'Note / TrxID (Optional)')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={pick(lang, 'যেমন: বিকাশ TrxID বা রসিদ নং', 'e.g., bKash TrxID or memo')}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            {/* Duplicate Payment Guard Warning */}
            {recentDupWarning && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    {pick(
                      lang,
                      'সতর্কতা: একই কাস্টমারের সমপরিমাণ পেমেন্ট মাত্র ২ মিনিটের মধ্যে একবার নেওয়া হয়েছে। এটি কি সত্যিই আরেকটি আলাদা পেমেন্ট?',
                      'Warning: An identical payment for this customer was recorded within the last 2 minutes. Confirm only if this is a genuinely separate payment.'
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIdempotencyKey(makeCollectionKey());
                      submitCollection(true);
                    }}
                    disabled={saving}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
                  >
                    {pick(lang, 'হ্যাঁ, আলাদা পেমেন্ট হিসেবে নিন', 'Yes, Record Separate Payment')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentDupWarning(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                  >
                    {pick(lang, 'বাতিল', 'Cancel')}
                  </button>
                </div>
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
            >
              <HandCoins className="w-4 h-4" />
              {saving
                ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : pick(lang, 'বাকি আদায় সংরক্ষণ করুন', 'Record Collection')}
            </button>
          </form>
        </section>

        {/* Collections History Table */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'বাকি আদায়ের ইতিহাস', 'Payment Collection History')}
            </h2>
          </div>

          {collectionEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {pick(lang, 'এখনো কোনো বাকি আদায় রেকর্ড হয়নি।', 'No baki collections recorded yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                    <th className="py-3 px-4">{pick(lang, 'কাস্টমার ও মাধ্যম', 'Customer & Method')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'আদায়', 'Collected')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {collectionEntries.map((entry) => {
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
                            {entry.customerNameSnapshot || '—'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {entry.paymentMethod
                              ? PAYMENT_METHOD_LABELS[entry.paymentMethod][lang]
                              : ''}
                            {entry.note ? ` · ${entry.note}` : ''}
                            {isReversed ? ` · ${pick(lang, 'বাতিলকৃত', 'Reversed')}` : ''}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-bold num whitespace-nowrap ${
                            isReversed ? 'line-through text-slate-400' : 'text-emerald-700'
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
                              title={pick(lang, 'রসিদ প্রিন্ট', 'Print Receipt')}
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            {!isReversed && (
                              <button
                                type="button"
                                onClick={() => setReversingEntry(entry)}
                                className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                                title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse Payment')}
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
