import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  Calendar,
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import type { PaymentMethod } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHOD_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { addDaysISO, formatDisplayDate, getTodayISO } from '../utils/dates';
import { formatCount, parseTakaToPoisha, poishaToInputString } from '../utils/money';
import {
  getTallyDailySummaries,
  loadShopTallyItems,
  saveShopTallyItems,
  summarizeTallyForDate,
  type TallySaleItem,
} from '../utils/tallyStorage';

const QUICK_AMOUNTS_TAKA = [10, 20, 50, 100, 200, 500] as const;

function makeTallyId(): string {
  return `tally_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function QuickTallySales() {
  const { db, activeShop, lang, settings, fmtMoney, refreshData, showToast } = useApp();

  const today = getTodayISO();
  const yesterday = addDaysISO(today, -1);

  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [items, setItems] = useState<TallySaleItem[]>([]);
  const [amountText, setAmountText] = useState('');
  const [itemNote, setItemNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [formError, setFormError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'posted'>('all');
  const [posting, setPosting] = useState(false);

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeShop) {
      setItems([]);
      return;
    }
    setItems(loadShopTallyItems(activeShop.id));
  }, [activeShop]);

  const persistItems = (next: TallySaleItem[]) => {
    setItems(next);
    if (activeShop) {
      saveShopTallyItems(activeShop.id, next);
    }
  };

  const summary = useMemo(
    () => summarizeTallyForDate(items, selectedDate),
    [items, selectedDate]
  );

  const dailyOverviews = useMemo(() => getTallyDailySummaries(items), [items]);

  const recentNoteChips = useMemo(() => {
    const seen = new Set<string>();
    const chips: string[] = [];
    for (const item of summary.dateItems) {
      const trimmed = item.itemNote.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      chips.push(trimmed);
      if (chips.length >= 6) break;
    }
    return chips;
  }, [summary.dateItems]);

  const numberedDateItems = useMemo(() => {
    // Newest entries first, preserving 1-based counter serial order
    return summary.dateItems.map((item, idx) => ({
      item,
      serial: summary.dateItems.length - idx,
    }));
  }, [summary.dateItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return numberedDateItems.filter(({ item }) => {
      if (statusFilter === 'pending' && item.postedEntryId) return false;
      if (statusFilter === 'posted' && !item.postedEntryId) return false;
      if (!q) return true;
      const noteMatch = item.itemNote.toLowerCase().includes(q);
      const amountMatch = poishaToInputString(item.amountPoisha).includes(q);
      const formattedMatch = fmtMoney(item.amountPoisha).toLowerCase().includes(q);
      return noteMatch || amountMatch || formattedMatch;
    });
  }, [numberedDateItems, searchQuery, statusFilter, fmtMoney]);

  const filteredTotalPoisha = useMemo(
    () => filteredItems.reduce((sum, row) => sum + row.item.amountPoisha, 0),
    [filteredItems]
  );

  const handleQuickChipAdd = (taka: number) => {
    const parsed = parseTakaToPoisha(amountText);
    const currentPoisha = parsed.ok ? parsed.poisha : 0;
    const nextPoisha = currentPoisha + taka * 100;
    setAmountText(poishaToInputString(nextPoisha));
    setFormError('');
    amountInputRef.current?.focus();
  };

  const handleAddQuickSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;

    const parsed = parseTakaToPoisha(amountText);
    if (!parsed.ok || parsed.poisha <= 0) {
      setFormError(pick(lang, 'সঠিক বিক্রির টাকা লিখুন।', 'Enter a valid sale amount.'));
      amountInputRef.current?.focus();
      return;
    }

    const newItem: TallySaleItem = {
      id: makeTallyId(),
      date: selectedDate,
      time: getCurrentTimeHHMM(),
      amountPoisha: parsed.poisha,
      itemNote: itemNote.trim(),
      paymentMethod,
    };

    const next = [newItem, ...items];
    persistItems(next);
    setAmountText('');
    setItemNote('');
    setFormError('');
    amountInputRef.current?.focus();
  };

  const handleDeleteItem = (id: string) => {
    const target = items.find((it) => it.id === id);
    if (!target || target.postedEntryId) return;
    persistItems(items.filter((it) => it.id !== id));
  };

  const handlePostToMainSales = async () => {
    if (!activeShop || posting || summary.unpostedCount === 0) return;

    const unpostedForDate = summary.dateItems.filter((it) => !it.postedEntryId);
    if (unpostedForDate.length === 0) return;

    // Group by payment method so each method's cash flow stays accurate in the main ledger
    const groups = new Map<PaymentMethod, TallySaleItem[]>();
    for (const item of unpostedForDate) {
      const list = groups.get(item.paymentMethod) ?? [];
      list.push(item);
      groups.set(item.paymentMethod, list);
    }

    setPosting(true);
    try {
      const postedMap = new Map<string, string>();
      const postedAt = new Date().toISOString();
      let totalPostedPoisha = 0;

      for (const [method, groupItems] of groups.entries()) {
        const groupSum = groupItems.reduce((sum, it) => sum + it.amountPoisha, 0);
        if (groupSum <= 0) continue;

        const countStr = formatCount(groupItems.length, lang, settings.useBanglaDigits);
        const noteText =
          lang === 'bn'
            ? `ছোট ছোট বিক্রি (${countStr}টি বিক্রি · ${PAYMENT_METHOD_LABELS[method].bn})`
            : `Quick Tally Sales (${groupItems.length} sales · ${PAYMENT_METHOD_LABELS[method].en})`;

        const entry = await db.recordSale({
          shopId: activeShop.id,
          date: selectedDate,
          totalPoisha: groupSum,
          paidNowPoisha: groupSum,
          paymentMethod: method,
          note: noteText,
          idempotencyKey: `tally_post_${selectedDate}_${method}_${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 6)}`,
        });

        totalPostedPoisha += groupSum;
        for (const it of groupItems) {
          postedMap.set(it.id, entry.id);
        }
      }

      const updatedItems = items.map((it) => {
        const entryId = postedMap.get(it.id);
        return entryId ? { ...it, postedEntryId: entryId, postedAt } : it;
      });
      persistItems(updatedItems);
      await refreshData();

      showToast(
        pick(
          lang,
          `${fmtMoney(totalPostedPoisha)} (${formatCount(unpostedForDate.length, lang, settings.useBanglaDigits)}টি ছোট বিক্রি) মূল বিক্রির খাতায় যুক্ত হয়েছে।`,
          `Posted ${fmtMoney(totalPostedPoisha)} (${unpostedForDate.length} tally sales) to the main sales ledger.`
        )
      );
    } catch (err) {
      showToast(
        translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang),
        'error'
      );
    } finally {
      setPosting(false);
    }
  };

  const nonCashBreakdown = (['bkash', 'nagad', 'rocket', 'bank'] as PaymentMethod[]).filter(
    (m) => summary.byMethod[m] > 0
  );

  return (
    <div className="space-y-6">
      {/* Date Selector Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold text-slate-900">
            {formatDisplayDate(selectedDate, lang, settings.useBanglaDigits)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              selectedDate === today
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {pick(lang, 'আজ', 'Today')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(yesterday)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              selectedDate === yesterday
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {pick(lang, 'গতকাল', 'Yesterday')}
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* 3-Card Live Running Total Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'এই দিনের মোট ছোট ছোট বিক্রি', 'Total Quick Tally Sales')}
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 num">
            {fmtMoney(summary.totalPoisha)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              <strong className="text-slate-800 num">
                {formatCount(summary.totalCount, lang, settings.useBanglaDigits)}
              </strong>{' '}
              {pick(lang, 'বার বিক্রি', 'sales')}
            </span>
            <span>·</span>
            <span>
              {pick(lang, 'গড়:', 'Avg:')} <strong className="num">{fmtMoney(summary.averagePoisha)}</strong>
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'মূল খাতায় যোগের জন্য বাকি (পেন্ডিং)', 'Pending to Post to Main Sales')}
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-blue-700 num">
                {fmtMoney(summary.unpostedPoisha)}
              </span>
              <span className="text-xs text-slate-500 num">
                ({formatCount(summary.unpostedCount, lang, settings.useBanglaDigits)}{' '}
                {pick(lang, 'টি', 'items')})
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={summary.unpostedCount === 0 || posting}
            onClick={handlePostToMainSales}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 rounded-lg transition-colors"
          >
            <ArrowRightCircle className="w-4 h-4" />
            {posting
              ? pick(lang, 'খাতায় যুক্ত হচ্ছে...', 'Posting...')
              : pick(lang, 'মূল বিক্রিতে যোগ করুন', 'Post to Main Sales')}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500">
            {pick(lang, 'মাধ্যম অনুযায়ী ও খাতায় যুক্ত', 'Method Breakdown & Posted')}
          </div>
          <div className="text-xs text-slate-700 space-y-1">
            <div className="flex justify-between">
              <span>{PAYMENT_METHOD_LABELS.cash[lang]}:</span>
              <strong className="num text-slate-900">{fmtMoney(summary.byMethod.cash)}</strong>
            </div>
            {nonCashBreakdown.map((m) => (
              <div key={m} className="flex justify-between">
                <span>{PAYMENT_METHOD_LABELS[m][lang]}:</span>
                <strong className="num text-slate-900">{fmtMoney(summary.byMethod[m])}</strong>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-emerald-700 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {pick(lang, 'খাতায় যুক্ত হয়েছে:', 'Posted to Ledger:')}
            </span>
            <strong className="text-emerald-700 num">{fmtMoney(summary.postedPoisha)}</strong>
          </div>
        </div>
      </div>

      {/* Main Split: Fast Entry Form + Live Scrollable Tally List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Fast Counter Entry Form */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'ছোট ছোট বিক্রি লিখুন', 'Quick Add Tally Sale')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {pick(
              lang,
              'সারাদিন ১০০–২০০টি ছোট ছোট বিক্রি দ্রুত লিখে রাখুন—সঙ্গে সঙ্গে মোট হিসাব দেখাবে।',
              'Log 100–200 small counter sales fast—your running total updates live.'
            )}
          </p>

          <form onSubmit={handleAddQuickSale} className="mt-4 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">
                  {pick(lang, 'বিক্রির টাকা *', 'Amount (BDT) *')}
                </label>
                {amountText && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountText('');
                      amountInputRef.current?.focus();
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-red-600"
                  >
                    {pick(lang, 'মুছুন', 'Clear')}
                  </button>
                )}
              </div>
              <input
                ref={amountInputRef}
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setFormError('');
                }}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-xl font-bold num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />

              {/* Quick Add-Amount Chips */}
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {QUICK_AMOUNTS_TAKA.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleQuickChipAdd(amt)}
                    className="py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md transition-colors num"
                  >
                    +{formatCount(amt, lang, settings.useBanglaDigits)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {pick(lang, 'পণ্যের নাম / বিবরণ (ঐচ্ছিক)', 'Item / Note (Optional)')}
              </label>
              <input
                type="text"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                placeholder={pick(lang, 'যেমন: চা-বিস্কুট, চাল ১ কেজি, সাবান', 'e.g., Tea, Rice 1kg, Soap')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />

              {recentNoteChips.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recentNoteChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setItemNote(chip);
                        amountInputRef.current?.focus();
                      }}
                      className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md truncate max-w-[140px]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {pick(lang, 'পেমেন্ট মাধ্যম', 'Payment Method')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      paymentMethod === m
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {PAYMENT_METHOD_LABELS[m][lang]}
                  </button>
                ))}
              </div>
            </div>

            {formError && <p className="text-sm text-red-600">{formError}</p>}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              {pick(lang, '+ বিক্রি যোগ করুন', '+ Add Quick Sale')}
            </button>
          </form>
        </section>

        {/* Live Scrollable Tally List */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                {pick(lang, 'ছোট ছোট বিক্রির তালিকা', 'Quick Tally List')}
              </h2>
              <span className="px-2 py-0.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-full num">
                {formatCount(summary.totalCount, lang, settings.useBanglaDigits)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={pick(lang, 'পণ্য বা টাকা খুঁজুন...', 'Search item or amount...')}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-blue-600 focus:outline-none w-44"
                />
              </div>

              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', pick(lang, 'সব', 'All')],
                    ['pending', pick(lang, 'পেন্ডিং', 'Pending')],
                    ['posted', pick(lang, 'খাতায় যুক্ত', 'Posted')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      statusFilter === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {summary.totalCount === 0
                ? pick(
                    lang,
                    'এই তারিখে এখনো কোনো ছোট বিক্রি যোগ করা হয়নি। পাশের ফর্ম থেকে প্রথম বিক্রিটি লিখুন।',
                    'No quick tally sales recorded for this date yet. Add your first sale on the left.'
                  )
                : pick(
                    lang,
                    'খোঁজা বা ফিল্টারের সাথে মিলে এমন কোনো বিক্রি পাওয়া যায়নি।',
                    'No tally sales match your current search or filter.'
                  )}
            </div>
          ) : (
            <div className="max-h-[540px] overflow-y-auto overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 w-16">{pick(lang, 'ক্রম', '#')}</th>
                    <th className="py-2.5 px-4">{pick(lang, 'সময় ও বিবরণ', 'Time & Item')}</th>
                    <th className="py-2.5 px-4">{pick(lang, 'মাধ্যম', 'Method')}</th>
                    <th className="py-2.5 px-4 text-right">{pick(lang, 'টাকা', 'Amount')}</th>
                    <th className="py-2.5 px-4 text-center">{pick(lang, 'অবস্থা', 'Status')}</th>
                    <th className="py-2.5 px-4 text-right">{pick(lang, 'মুছুন', 'Del')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map(({ item, serial }) => {
                    const isPosted = Boolean(item.postedEntryId);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 text-xs font-medium text-slate-500 num whitespace-nowrap">
                          #{formatCount(serial, lang, settings.useBanglaDigits)}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">
                            {item.itemNote || pick(lang, 'খুচরা বিক্রি', 'Counter Sale')}
                          </div>
                          <div className="text-[11px] text-slate-400 num">
                            {formatCount(item.time, lang, settings.useBanglaDigits)}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[item.paymentMethod]?.[lang] ??
                            PAYMENT_METHOD_LABELS.cash[lang]}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-900 num whitespace-nowrap">
                          {fmtMoney(item.amountPoisha)}
                        </td>
                        <td className="py-2.5 px-4 text-center whitespace-nowrap">
                          {isPosted ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-full">
                              <CheckCircle2 className="w-3 h-3" />
                              {pick(lang, 'খাতায় যুক্ত', 'Posted')}
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 rounded-full">
                              {pick(lang, 'পেন্ডিং', 'Pending')}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {!isPosted ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                              title={pick(lang, 'এন্ট্রি মুছুন', 'Delete Entry')}
                              aria-label={pick(lang, 'এন্ট্রি মুছুন', 'Delete Entry')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Sticky Bottom Grand-Total Bar */}
          {filteredItems.length > 0 && (
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">
                {pick(lang, 'সর্বমোট', 'Total')} (
                <span className="num">
                  {formatCount(filteredItems.length, lang, settings.useBanglaDigits)}
                </span>{' '}
                {pick(lang, 'টি বিক্রি', 'sales')}):
              </span>
              <strong className="text-lg font-bold text-slate-900 num">
                {fmtMoney(filteredTotalPoisha)}
              </strong>
            </div>
          )}
        </section>
      </div>

      {/* Recent Days Tally History Strip */}
      {dailyOverviews.length > 1 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {pick(lang, 'সাম্প্রতিক দিনের ছোট ছোট বিক্রির হিসাব', 'Recent Days Tally Summary')}
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {dailyOverviews.map((day) => {
              const active = day.date === selectedDate;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-600">
                    {formatDisplayDate(day.date, lang, settings.useBanglaDigits)}
                  </div>
                  <div className="text-sm font-bold text-slate-900 num mt-0.5">
                    {fmtMoney(day.totalPoisha)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 num">
                    {formatCount(day.count, lang, settings.useBanglaDigits)}{' '}
                    {pick(lang, 'বার বিক্রি', 'sales')}
                    {day.unpostedCount > 0
                      ? ` · ${pick(lang, 'পেন্ডিং:', 'Pending:')} ${fmtMoney(day.unpostedPoisha)}`
                      : ''}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
