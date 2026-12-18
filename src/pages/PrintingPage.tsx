import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  EXPENSE_CATEGORY_LABELS,
  LEDGER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  pick,
} from '../i18n/translations';
import { formatDisplayDate, getMonthStartISO, getTodayISO } from '../utils/dates';
import {
  computeCustomerStatement,
  computePeriodSummary,
} from '../utils/ledgerMath';

type PrintKind =
  | 'daily_closing'
  | 'customer_statement'
  | 'baki_directory'
  | 'expense_report'
  | 'voucher';

export function PrintingPage() {
  const {
    lang,
    settings,
    activeShop,
    customersWithBalances,
    ledgerEntries,
    cashInHandPoisha,
    totalMarketBakiPoisha,
    fmtMoney,
    routeIntent,
    clearRouteIntent,
  } = useApp();

  const today = getTodayISO();
  const [kind, setKind] = useState<PrintKind>('daily_closing');
  const [closingDate, setClosingDate] = useState(today);
  const [customerId, setCustomerId] = useState(customersWithBalances[0]?.id ?? '');
  const [voucherEntryId, setVoucherEntryId] = useState(ledgerEntries[0]?.id ?? '');
  const [fromDate, setFromDate] = useState(getMonthStartISO(today));
  const [toDate, setToDate] = useState(today);

  useEffect(() => {
    if (routeIntent?.printDocument) {
      const doc = routeIntent.printDocument;
      setKind(doc.kind);
      if (doc.kind === 'daily_closing') setClosingDate(doc.date);
      if (doc.kind === 'customer_statement') setCustomerId(doc.customerId);
      if (doc.kind === 'voucher') setVoucherEntryId(doc.entryId);
      if (doc.kind === 'expense_report') {
        setFromDate(doc.fromDate);
        setToDate(doc.toDate);
      }
      clearRouteIntent();
    }
  }, [routeIntent, clearRouteIntent]);

  useEffect(() => {
    if (!customerId && customersWithBalances[0]) setCustomerId(customersWithBalances[0].id);
    if (!voucherEntryId && ledgerEntries[0]) setVoucherEntryId(ledgerEntries[0].id);
  }, [customersWithBalances, ledgerEntries, customerId, voucherEntryId]);

  const dailySummary = useMemo(
    () => computePeriodSummary(ledgerEntries, closingDate, closingDate),
    [ledgerEntries, closingDate]
  );

  const dailyEntries = useMemo(
    () => ledgerEntries.filter((e) => e.date === closingDate),
    [ledgerEntries, closingDate]
  );

  const selectedCustomer = useMemo(
    () => customersWithBalances.find((c) => c.id === customerId) ?? null,
    [customersWithBalances, customerId]
  );

  const statementRows = useMemo(
    () => (selectedCustomer ? computeCustomerStatement(selectedCustomer.id, ledgerEntries) : []),
    [selectedCustomer, ledgerEntries]
  );

  const bakiCustomers = useMemo(
    () =>
      customersWithBalances
        .filter((c) => c.outstandingBakiPoisha > 0)
        .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha),
    [customersWithBalances]
  );

  const expenseEntries = useMemo(
    () =>
      ledgerEntries.filter(
        (e) =>
          e.type === 'expense' &&
          e.status === 'posted' &&
          e.date >= fromDate &&
          e.date <= toDate
      ),
    [ledgerEntries, fromDate, toDate]
  );

  const voucherEntry = useMemo(
    () => ledgerEntries.find((e) => e.id === voucherEntryId) ?? null,
    [ledgerEntries, voucherEntryId]
  );

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Control Bar (Hidden in Print/PDF) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'প্রিন্ট ও PDF ডকুমেন্ট সেন্টার', 'Print & PDF Document Center')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {pick(
                lang,
                'যেকোনো রিপোর্ট বা রসিদ প্রিন্ট করুন অথবা প্রিন্ট ডায়ালগ থেকে "Save as PDF" হিসেবে সংরক্ষণ করুন।',
                'Print directly to your shop printer or choose "Save as PDF" in the print dialog.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            {pick(lang, 'প্রিন্ট / PDF সংরক্ষণ', 'Print / Save PDF')}
          </button>
        </div>

        {/* Document Type Selector */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['daily_closing', pick(lang, 'দৈনিক ক্লোজিং রিপোর্ট', 'Daily Closing Report')],
              ['customer_statement', pick(lang, 'কাস্টমার বাকি স্টেটমেন্ট', 'Customer Statement')],
              ['baki_directory', pick(lang, 'সকল বাকি তালিকা', 'All Baki Directory')],
              ['expense_report', pick(lang, 'খরচের রিপোর্ট', 'Expense Report')],
              ['voucher', pick(lang, 'একক ভাউচার / রসিদ', 'Single Voucher / Receipt')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setKind(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                kind === id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Contextual Parameters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          {kind === 'daily_closing' && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span>{pick(lang, 'তারিখ:', 'Date:')}</span>
              <input
                type="date"
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </label>
          )}

          {kind === 'customer_statement' && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span>{pick(lang, 'কাস্টমার:', 'Customer:')}</span>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                {customersWithBalances.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({fmtMoney(c.outstandingBakiPoisha)})
                  </option>
                ))}
              </select>
            </label>
          )}

          {kind === 'expense_report' && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <span>{pick(lang, 'সময়কাল:', 'Range:')}</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <span>—</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          )}

          {kind === 'voucher' && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span>{pick(lang, 'ভাউচার নির্বাচন:', 'Select Voucher:')}</span>
              <select
                value={voucherEntryId}
                onChange={(e) => setVoucherEntryId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                {ledgerEntries.slice(0, 60).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.voucherNo} · {LEDGER_TYPE_LABELS[e.type][lang]} · {fmtMoney(e.totalPoisha)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Printable A4 Sheet */}
      <article className="print-container bg-white border border-slate-200 rounded-xl p-8 max-w-3xl mx-auto">
        {/* Formal Shop Letterhead */}
        <header className="text-center pb-5 border-b-2 border-slate-900">
          <h1 className="text-2xl font-bold text-slate-900">{activeShop?.name}</h1>
          {activeShop?.address && <p className="text-sm text-slate-600 mt-0.5">{activeShop.address}</p>}
          <p className="text-xs text-slate-600 mt-1">
            {activeShop?.ownerName ? `${pick(lang, 'স্বত্বাধিকারী:', 'Proprietor:')} ${activeShop.ownerName}` : ''}
            {activeShop?.phone ? ` · ${pick(lang, 'মোবাইল:', 'Phone:')} ${activeShop.phone}` : ''}
          </p>
        </header>

        {/* 1. Daily Closing Report */}
        {kind === 'daily_closing' && (
          <div className="mt-6 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {pick(lang, 'দৈনিক হিসাব ক্লোজিং রিপোর্ট', 'Daily Closing Report')}
              </h2>
              <span className="text-sm font-medium text-slate-700">
                {formatDisplayDate(closingDate, lang, settings.useBanglaDigits)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'মোট বিক্রি', 'Total Sales')}</div>
                <div className="font-bold num mt-1">{fmtMoney(dailySummary.totalSalesPoisha)}</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">
                  {pick(lang, 'নতুন বিক্রির নগদ', 'New Sale Cash')}
                </div>
                <div className="font-bold num mt-1">{fmtMoney(dailySummary.newSaleCashPoisha)}</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">
                  {pick(lang, 'পুরানো বাকি আদায়', 'Old Baki Collected')}
                </div>
                <div className="font-bold num mt-1">
                  {fmtMoney(dailySummary.oldBakiCollectedPoisha)}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'মোট খরচ', 'Total Expenses')}</div>
                <div className="font-bold num mt-1">{fmtMoney(dailySummary.totalExpensesPoisha)}</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">
                  {pick(lang, 'দৈনিক নিট নগদ প্রবাহ', 'Daily Net Cash Flow')}
                </div>
                <div className="font-bold num mt-1">
                  {fmtMoney(dailySummary.netCashFlowPoisha, { showSign: true })}
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">
                  {pick(lang, 'সর্বমোট হাতে নগদ', 'Total Cash in Hand')}
                </div>
                <div className="font-bold num mt-1">{fmtMoney(cashInHandPoisha)}</div>
              </div>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-y border-slate-300 bg-slate-50">
                  <th className="py-2 px-2">{pick(lang, 'ভাউচার', 'Voucher')}</th>
                  <th className="py-2 px-2">{pick(lang, 'বিবরণ', 'Details')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'নগদ (+/-)', 'Cash')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'বাকি (+/-)', 'Baki')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {dailyEntries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-2 num-mono">{e.voucherNo}</td>
                    <td className="py-2 px-2">
                      {LEDGER_TYPE_LABELS[e.type][lang]}
                      {e.customerNameSnapshot ? ` — ${e.customerNameSnapshot}` : ''}
                      {e.note ? ` (${e.note})` : ''}
                    </td>
                    <td className="py-2 px-2 text-right num">
                      {e.cashDeltaPoisha !== 0 ? fmtMoney(e.cashDeltaPoisha, { showSign: true }) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right num">
                      {e.bakiDeltaPoisha !== 0 ? fmtMoney(e.bakiDeltaPoisha, { showSign: true }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. Customer Statement */}
        {kind === 'customer_statement' && selectedCustomer && (
          <div className="mt-6 space-y-5">
            <div className="flex justify-between items-start gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {pick(lang, 'কাস্টমার বাকি স্টেটমেন্ট', 'Customer Baki Statement')}
                </h2>
                <p className="text-sm font-semibold mt-1">{selectedCustomer.name}</p>
                <p className="text-xs text-slate-600">
                  {selectedCustomer.phone} {selectedCustomer.address ? `· ${selectedCustomer.address}` : ''}
                </p>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">
                  {pick(lang, 'বর্তমান বকেয়া', 'Current Outstanding')}
                </div>
                <div className="text-xl font-bold num text-slate-900">
                  {fmtMoney(selectedCustomer.outstandingBakiPoisha)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {formatDisplayDate(today, lang, settings.useBanglaDigits)}
                </div>
              </div>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-y border-slate-300 bg-slate-50">
                  <th className="py-2 px-2">{pick(lang, 'তারিখ', 'Date')}</th>
                  <th className="py-2 px-2">{pick(lang, 'ভাউচার ও বিবরণ', 'Voucher & Note')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'বাকি (+)', 'Baki (+)')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'জমা (-)', 'Paid (-)')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'জের', 'Balance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {statementRows.map(({ entry, runningBakiPoisha }) => (
                  <tr key={entry.id}>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {formatDisplayDate(entry.date, lang, settings.useBanglaDigits)}
                    </td>
                    <td className="py-2 px-2">
                      <span className="num-mono font-medium">{entry.voucherNo}</span> ·{' '}
                      {LEDGER_TYPE_LABELS[entry.type][lang]}
                      {entry.note ? ` (${entry.note})` : ''}
                    </td>
                    <td className="py-2 px-2 text-right num">
                      {entry.bakiDeltaPoisha > 0 ? fmtMoney(entry.bakiDeltaPoisha) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right num">
                      {entry.bakiDeltaPoisha < 0 ? fmtMoney(Math.abs(entry.bakiDeltaPoisha)) : '—'}
                    </td>
                    <td className="py-2 px-2 text-right num font-semibold">
                      {fmtMoney(runningBakiPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. Full Baki Directory */}
        {kind === 'baki_directory' && (
          <div className="mt-6 space-y-5">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold text-slate-900">
                {pick(lang, 'সকল বকেয়া কাস্টমার তালিকা', 'All Outstanding Baki Directory')}
              </h2>
              <span className="text-sm font-bold num">
                {pick(lang, 'মোট বাকি:', 'Total Baki:')} {fmtMoney(totalMarketBakiPoisha)}
              </span>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-y border-slate-300 bg-slate-50">
                  <th className="py-2 px-2">#</th>
                  <th className="py-2 px-2">{pick(lang, 'কাস্টমার', 'Customer')}</th>
                  <th className="py-2 px-2">{pick(lang, 'মোবাইল ও ঠিকানা', 'Phone & Address')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'বর্তমান বকেয়া', 'Outstanding')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {bakiCustomers.map((c, i) => (
                  <tr key={c.id}>
                    <td className="py-2 px-2 num">{i + 1}</td>
                    <td className="py-2 px-2 font-medium">{c.name}</td>
                    <td className="py-2 px-2">
                      {c.phone || '—'} {c.address ? `· ${c.address}` : ''}
                    </td>
                    <td className="py-2 px-2 text-right font-bold num">
                      {fmtMoney(c.outstandingBakiPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 4. Expense Report */}
        {kind === 'expense_report' && (
          <div className="mt-6 space-y-5">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold text-slate-900">
                {pick(lang, 'দোকানের খরচের রিপোর্ট', 'Shop Expense Report')}
              </h2>
              <span className="text-xs text-slate-600">
                {formatDisplayDate(fromDate, lang, settings.useBanglaDigits)} —{' '}
                {formatDisplayDate(toDate, lang, settings.useBanglaDigits)}
              </span>
            </div>

            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-y border-slate-300 bg-slate-50">
                  <th className="py-2 px-2">{pick(lang, 'তারিখ ও ভাউচার', 'Date & Voucher')}</th>
                  <th className="py-2 px-2">{pick(lang, 'খাত', 'Category')}</th>
                  <th className="py-2 px-2">{pick(lang, 'বিবরণ', 'Note')}</th>
                  <th className="py-2 px-2 text-right">{pick(lang, 'টাকা', 'Amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {expenseEntries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {formatDisplayDate(e.date, lang, settings.useBanglaDigits)} ·{' '}
                      <span className="num-mono">{e.voucherNo}</span>
                    </td>
                    <td className="py-2 px-2">
                      {e.expenseCategory ? EXPENSE_CATEGORY_LABELS[e.expenseCategory][lang] : '—'}
                    </td>
                    <td className="py-2 px-2">{e.note || '—'}</td>
                    <td className="py-2 px-2 text-right font-semibold num">
                      {fmtMoney(e.totalPoisha)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-900 font-bold">
                  <td colSpan={3} className="py-2.5 px-2 text-right">
                    {pick(lang, 'সর্বমোট খরচ:', 'Total Expenses:')}
                  </td>
                  <td className="py-2.5 px-2 text-right num">
                    {fmtMoney(expenseEntries.reduce((s, e) => s + e.totalPoisha, 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* 5. Single Voucher / Receipt */}
        {kind === 'voucher' && voucherEntry && (
          <div className="mt-6 space-y-5">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {LEDGER_TYPE_LABELS[voucherEntry.type][lang]} — {pick(lang, 'রসিদ', 'Voucher')}
                </h2>
                <p className="text-xs num-mono text-slate-600 mt-1">
                  {pick(lang, 'ভাউচার নং:', 'Voucher #:')} {voucherEntry.voucherNo}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <div>{formatDisplayDate(voucherEntry.date, lang, settings.useBanglaDigits)}</div>
                {voucherEntry.status === 'reversed' && (
                  <div className="font-bold text-red-600 mt-1">
                    {pick(lang, 'বাতিল / সমন্বয়কৃত', 'REVERSED / VOID')}
                  </div>
                )}
              </div>
            </div>

            <div className="border border-slate-300 rounded-lg divide-y divide-slate-200 text-sm">
              {voucherEntry.customerNameSnapshot && (
                <div className="px-4 py-3 flex justify-between">
                  <span className="text-slate-600">{pick(lang, 'কাস্টমার', 'Customer')}</span>
                  <span className="font-semibold">{voucherEntry.customerNameSnapshot}</span>
                </div>
              )}
              <div className="px-4 py-3 flex justify-between">
                <span className="text-slate-600">{pick(lang, 'মোট পরিমাণ', 'Total Amount')}</span>
                <span className="font-bold text-lg num">{fmtMoney(voucherEntry.totalPoisha)}</span>
              </div>
              {voucherEntry.type === 'daily_sale' && (
                <>
                  <div className="px-4 py-3 flex justify-between">
                    <span className="text-slate-600">{pick(lang, 'নগদ জমা', 'Cash Paid Now')}</span>
                    <span className="font-semibold num">{fmtMoney(voucherEntry.cashDeltaPoisha)}</span>
                  </div>
                  <div className="px-4 py-3 flex justify-between">
                    <span className="text-slate-600">{pick(lang, 'বাকি', 'Baki Added')}</span>
                    <span className="font-semibold num">{fmtMoney(voucherEntry.bakiDeltaPoisha)}</span>
                  </div>
                </>
              )}
              {voucherEntry.paymentMethod && (
                <div className="px-4 py-3 flex justify-between">
                  <span className="text-slate-600">{pick(lang, 'পেমেন্ট মাধ্যম', 'Payment Method')}</span>
                  <span>{PAYMENT_METHOD_LABELS[voucherEntry.paymentMethod][lang]}</span>
                </div>
              )}
              {voucherEntry.note && (
                <div className="px-4 py-3 flex justify-between gap-4">
                  <span className="text-slate-600">{pick(lang, 'বিবরণ / নোট', 'Note')}</span>
                  <span className="text-right">{voucherEntry.note}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer & Signature Line */}
        <footer className="mt-10 pt-6 border-t border-slate-200 flex items-end justify-between gap-6 text-xs text-slate-500">
          <div className="max-w-sm">
            {activeShop?.receiptFooter || pick(lang, 'ধন্যবাদ, আবার আসবেন!', 'Thank you!')}
          </div>
          <div className="text-center shrink-0">
            <div className="w-40 border-b border-slate-400 mb-1.5" />
            <div>{pick(lang, 'দোকানদারের স্বাক্ষর', 'Authorized Signature')}</div>
          </div>
        </footer>
      </article>
    </div>
  );
}
