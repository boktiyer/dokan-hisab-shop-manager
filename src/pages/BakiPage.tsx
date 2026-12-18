import React, { useMemo, useState } from 'react';
import {
  HandCoins,
  MessageSquareText,
  Plus,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { LedgerEntry } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { LEDGER_TYPE_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate, getTodayISO } from '../utils/dates';
import { formatCount, parseTakaToPoisha } from '../utils/money';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

function makeKey(): string {
  return `baki_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function BakiPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    customersWithBalances,
    ledgerEntries,
    totalMarketBakiPoisha,
    fmtMoney,
    refreshData,
    showToast,
    navigate,
  } = useApp();

  const [tab, setTab] = useState<'balances' | 'entries'>('balances');
  const [search, setSearch] = useState('');

  // Direct Baki Form
  const [customerId, setCustomerId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  const bakiCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customersWithBalances
      .filter((c) => c.outstandingBakiPoisha > 0)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
      )
      .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha);
  }, [customersWithBalances, search]);

  const bakiEntries = useMemo(() => {
    return ledgerEntries.filter(
      (e) =>
        e.type === 'manual_baki' ||
        e.type === 'opening_baki' ||
        (e.type === 'daily_sale' && e.bakiDeltaPoisha > 0)
    );
  }, [ledgerEntries]);

  const selectedCustomerObj = useMemo(
    () => customersWithBalances.find((c) => c.id === customerId) ?? null,
    [customersWithBalances, customerId]
  );

  const handleAddBaki = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!customerId) {
      setError(pick(lang, 'একজন কাস্টমার নির্বাচন করুন।', 'Please select a customer.'));
      return;
    }
    const parsed = parseTakaToPoisha(amountText);
    if (!parsed.ok || parsed.poisha <= 0) {
      setError(pick(lang, 'সঠিক বাকির পরিমাণ (টাকা) লিখুন।', 'Enter a valid baki amount.'));
      return;
    }

    setSaving(true);
    setError('');
    try {
      await db.recordManualBaki({
        shopId: activeShop.id,
        customerId,
        date,
        amountPoisha: parsed.poisha,
        dueDate: dueDate || undefined,
        note: note.trim(),
        idempotencyKey,
      });
      await refreshData();
      showToast(
        pick(
          lang,
          `${fmtMoney(parsed.poisha)} বাকি খাতায় যুক্ত করা হয়েছে।`,
          `Added ${fmtMoney(parsed.poisha)} to baki ledger.`
        )
      );
      setAmountText('');
      setDueDate('');
      setNote('');
      setIdempotencyKey(makeKey());
    } catch (err) {
      setError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'বাজারে মোট বকেয়া (বাকি)', 'Total Outstanding Baki')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-red-600 num">
            {fmtMoney(totalMarketBakiPoisha)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'বাকি আছে এমন কাস্টমার', 'Customers with Due')}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 num">
            {formatCount(
              customersWithBalances.filter((c) => c.outstandingBakiPoisha > 0).length,
              lang,
              settings.useBanglaDigits
            )}{' '}
            <span className="text-sm font-normal text-slate-500">{pick(lang, 'জন', '')}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'বাকি তালিকা প্রিন্ট', 'Print Baki Directory')}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {pick(lang, 'সকল বকেয়ার তালিকা PDF/প্রিন্ট করুন', 'Print all outstanding dues')}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              navigate('printing', { printDocument: { kind: 'baki_directory' } })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            {pick(lang, 'প্রিন্ট', 'Print')}
          </button>
        </div>
      </div>

      {/* Main Split: Direct Baki Form + Baki Accounts List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Direct Baki Entry Form */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'সরাসরি বাকি লিখুন', 'Record Direct Baki')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {pick(
              lang,
              'দৈনিক বিক্রির বাইরে কোনো কাস্টমারকে সরাসরি বাকি দিলে এখানে লিখুন।',
              'Record a direct baki entry outside of a daily cash/split sale.'
            )}
          </p>

          <form onSubmit={handleAddBaki} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'কাস্টমার নির্বাচন করুন *', 'Select Customer *')}
              </label>
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setIdempotencyKey(makeKey());
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">
                  {pick(lang, '-- কাস্টমার বাছাই করুন --', '-- Choose Customer --')}
                </option>
                {customersWithBalances.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({fmtMoney(c.outstandingBakiPoisha)})
                  </option>
                ))}
              </select>
              {selectedCustomerObj && (
                <div className="mt-1.5 text-xs text-slate-600">
                  {pick(lang, 'বর্তমান বকেয়া:', 'Current Due:')}{' '}
                  <strong className="text-red-600 num">
                    {fmtMoney(selectedCustomerObj.outstandingBakiPoisha)}
                  </strong>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'বাকির পরিমাণ (টাকা) *', 'Baki Amount (BDT) *')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setIdempotencyKey(makeKey());
                }}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base font-semibold num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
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
                  {pick(lang, 'পরিশোধের তারিখ (ঐচ্ছিক)', 'Due Date (Optional)')}
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'বিবরণ / নোট', 'Note / Details')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={pick(lang, 'যেমন: মালামাল বাকি নেওয়া', 'e.g., Goods taken on credit')}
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
                : pick(lang, 'বাকি খাতায় যুক্ত করুন', 'Add to Baki Ledger')}
            </button>
          </form>
        </section>

        {/* Right Panel: Customer Baki Balances OR Baki Entries Log */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setTab('balances')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'balances'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pick(lang, 'কাস্টমার অনুযায়ী বকেয়া', 'Customer Balances')}
              </button>
              <button
                type="button"
                onClick={() => setTab('entries')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === 'entries'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pick(lang, 'বাকি এন্ট্রি ইতিহাস', 'Baki Entry History')}
              </button>
            </div>

            {tab === 'balances' && (
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={pick(lang, 'কাস্টমার খুঁজুন...', 'Search customer...')}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}
          </div>

          {tab === 'balances' ? (
            bakiCustomers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {pick(lang, 'কোনো বকেয়া কাস্টমার নেই।', 'No customers with outstanding baki.')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">{pick(lang, 'কাস্টমার', 'Customer')}</th>
                      <th className="py-3 px-4">{pick(lang, 'শেষ লেনদেন', 'Last Activity')}</th>
                      <th className="py-3 px-4 text-right">{pick(lang, 'মোট বকেয়া', 'Outstanding')}</th>
                      <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bakiCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => navigate('customers', { customerId: c.id })}
                            className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                          >
                            {c.name}
                          </button>
                          <div className="text-xs text-slate-500 num-mono">{c.phone || '—'}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(c.lastActivityDate, lang, settings.useBanglaDigits)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-red-600 num whitespace-nowrap">
                          {fmtMoney(c.outstandingBakiPoisha)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => navigate('collections', { customerId: c.id })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                            >
                              <HandCoins className="w-3.5 h-3.5" />
                              {pick(lang, 'আদায়', 'Collect')}
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('whatsapp', { customerId: c.id })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              <MessageSquareText className="w-3.5 h-3.5" />
                              {pick(lang, 'রিমাইন্ডার', 'Remind')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'ভাউচার ও তারিখ', 'Voucher & Date')}</th>
                    <th className="py-3 px-4">{pick(lang, 'কাস্টমার ও ধরন', 'Customer & Type')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'বাকির পরিমাণ', 'Baki Added')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'সমন্বয়', 'Reverse')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bakiEntries.map((entry) => {
                    const isReversed = entry.status === 'reversed';
                    return (
                      <tr key={entry.id} className={isReversed ? 'opacity-60' : ''}>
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
                            {LEDGER_TYPE_LABELS[entry.type][lang]}
                            {entry.note ? ` · ${entry.note}` : ''}
                            {isReversed ? ` · ${pick(lang, 'বাতিলকৃত', 'Reversed')}` : ''}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-semibold num whitespace-nowrap ${
                            isReversed ? 'line-through text-slate-400' : 'text-red-600'
                          }`}
                        >
                          {fmtMoney(entry.bakiDeltaPoisha)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {entry.status === 'posted' && (
                            <button
                              type="button"
                              onClick={() => setReversingEntry(entry)}
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded-md"
                              title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse entry')}
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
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
