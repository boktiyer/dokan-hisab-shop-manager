import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  HandCoins,
  MessageSquareText,
  Plus,
  Printer,
  RotateCcw,
  Search,
  UserPlus,
} from 'lucide-react';
import type { CustomerWithBalance, LedgerEntry } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { LEDGER_TYPE_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate, getTodayISO, isValidBDPhone } from '../utils/dates';
import { computeCustomerStatement } from '../utils/ledgerMath';
import { formatCount, parseTakaToPoisha, poishaToInputString } from '../utils/money';
import { Modal } from '../components/Modal';
import { ReverseEntryModal } from '../components/ReverseEntryModal';

export function CustomersPage() {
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

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'has_baki' | 'clear'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerWithBalance | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBakiText, setOpeningBakiText] = useState('');
  const [openingDate, setOpeningDate] = useState(getTodayISO());
  const [creditLimitText, setCreditLimitText] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);

  useEffect(() => {
    if (routeIntent?.customerId) {
      setSelectedCustomerId(routeIntent.customerId);
      clearRouteIntent();
    }
  }, [routeIntent, clearRouteIntent]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customersWithBalances.filter((c) => {
      if (filter === 'has_baki' && c.outstandingBakiPoisha <= 0) return false;
      if (filter === 'clear' && c.outstandingBakiPoisha > 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }, [customersWithBalances, search, filter]);

  const selectedCustomer = useMemo(
    () => customersWithBalances.find((c) => c.id === selectedCustomerId) ?? null,
    [customersWithBalances, selectedCustomerId]
  );

  const statementRows = useMemo(
    () => (selectedCustomer ? computeCustomerStatement(selectedCustomer.id, ledgerEntries) : []),
    [selectedCustomer, ledgerEntries]
  );

  const openAddModal = () => {
    setEditingCustomer(null);
    setName('');
    setPhone('');
    setAddress('');
    setOpeningBakiText('');
    setOpeningDate(getTodayISO());
    setCreditLimitText('');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (c: CustomerWithBalance) => {
    setEditingCustomer(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setOpeningBakiText(c.openingBakiPoisha > 0 ? poishaToInputString(c.openingBakiPoisha) : '');
    setOpeningDate(c.openingBakiDate);
    setCreditLimitText(c.creditLimitPoisha ? poishaToInputString(c.creditLimitPoisha) : '');
    setNotes(c.notes);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!name.trim()) {
      setFormError(pick(lang, 'কাস্টমারের নাম লেখা আবশ্যক।', 'Customer name is required.'));
      return;
    }
    if (phone.trim() && !isValidBDPhone(phone)) {
      setFormError(
        pick(
          lang,
          'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
          'Enter a valid Bangladeshi phone number (e.g., 017XXXXXXXX).'
        )
      );
      return;
    }

    let creditLimitPoisha: number | undefined;
    if (creditLimitText.trim()) {
      const parsedLimit = parseTakaToPoisha(creditLimitText);
      if (!parsedLimit.ok) {
        setFormError(pick(lang, 'সঠিক বাকির সীমা লিখুন।', 'Enter a valid credit limit amount.'));
        return;
      }
      creditLimitPoisha = parsedLimit.poisha;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editingCustomer) {
        await db.updateCustomer(activeShop.id, editingCustomer.id, {
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          creditLimitPoisha,
          notes: notes.trim(),
        });
        showToast(pick(lang, 'কাস্টমারের তথ্য হালনাগাদ হয়েছে।', 'Customer updated successfully.'));
      } else {
        let openingBakiPoisha = 0;
        if (openingBakiText.trim()) {
          const parsedOp = parseTakaToPoisha(openingBakiText);
          if (!parsedOp.ok) {
            setFormError(
              pick(lang, 'পূর্বের বকেয়ার সঠিক পরিমাণ লিখুন।', 'Enter a valid opening baki amount.')
            );
            setSaving(false);
            return;
          }
          openingBakiPoisha = parsedOp.poisha;
        }
        await db.createCustomer({
          shopId: activeShop.id,
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          openingBakiPoisha,
          openingBakiDate: openingDate,
          creditLimitPoisha,
          notes: notes.trim(),
        });
        showToast(pick(lang, 'নতুন কাস্টমার যুক্ত হয়েছে।', 'New customer added.'));
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSaving(false);
    }
  };

  // Detail View for Selected Customer
  if (selectedCustomer) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedCustomerId(null)}
              className="p-2 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-900">{selectedCustomer.name}</h2>
              <p className="text-sm text-slate-500">
                {selectedCustomer.phone || pick(lang, 'ফোন নম্বর নেই', 'No phone')}
                {selectedCustomer.address ? ` · ${selectedCustomer.address}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedCustomer.outstandingBakiPoisha > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => navigate('collections', { customerId: selectedCustomer.id })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  <HandCoins className="w-4 h-4" />
                  {pick(lang, 'বাকি আদায়', 'Collect Baki')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('whatsapp', { customerId: selectedCustomer.id })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <MessageSquareText className="w-4 h-4 text-emerald-700" />
                  {pick(lang, 'রিমাইন্ডার', 'Reminder')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                navigate('printing', {
                  printDocument: { kind: 'customer_statement', customerId: selectedCustomer.id },
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Printer className="w-4 h-4" />
              {pick(lang, 'স্টেটমেন্ট প্রিন্ট', 'Print Statement')}
            </button>
            <button
              type="button"
              onClick={() => openEditModal(selectedCustomer)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Edit3 className="w-4 h-4" />
              {pick(lang, 'তথ্য পরিবর্তন', 'Edit')}
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'বর্তমান বকেয়া (বাকি)', 'Current Outstanding Baki')}
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold num ${
                selectedCustomer.outstandingBakiPoisha > 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {fmtMoney(selectedCustomer.outstandingBakiPoisha)}
            </div>
            {selectedCustomer.creditLimitPoisha && selectedCustomer.creditLimitPoisha > 0 ? (
              <div className="mt-2 text-xs text-slate-500 num">
                {pick(lang, 'নির্ধারিত সীমা:', 'Credit Limit:')}{' '}
                {fmtMoney(selectedCustomer.creditLimitPoisha)}
              </div>
            ) : null}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'মোট বাকি দেওয়া হয়েছে', 'Total Baki Billed')}
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 num">
              {fmtMoney(selectedCustomer.totalBakiGivenPoisha)}
            </div>
            <div className="mt-2 text-xs text-slate-500 num">
              {pick(lang, 'পূর্বের প্রারম্ভিক জের:', 'Opening Baki:')}{' '}
              {fmtMoney(selectedCustomer.openingBakiPoisha)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'মোট আদায় হয়েছে', 'Total Collected')}
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700 num">
              {fmtMoney(selectedCustomer.totalCollectedPoisha)}
            </div>
            <div className="mt-2 text-xs text-slate-500">
              {selectedCustomer.notes || pick(lang, 'কোনো নোট নেই', 'No notes')}
            </div>
          </div>
        </div>

        {/* Auditable Customer Statement Table */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {pick(lang, 'কাস্টমার লেনদেন খাতা (স্টেটমেন্ট)', 'Customer Ledger Statement')}
            </h3>
            <span className="text-xs text-slate-500 num">
              {formatCount(statementRows.length, lang, settings.useBanglaDigits)}{' '}
              {pick(lang, 'টি এন্ট্রি', 'entries')}
            </span>
          </div>

          {statementRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {pick(lang, 'এই কাস্টমারের কোনো লেনদেন নেই।', 'No ledger entries for this customer.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">{pick(lang, 'তারিখ ও ভাউচার', 'Date & Voucher')}</th>
                    <th className="py-3 px-4">{pick(lang, 'বিবরণ', 'Description')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'বাকি (+)', 'Baki (+)')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'জমা (-)', 'Paid (-)')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'জের (ব্যালেন্স)', 'Balance')}</th>
                    <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statementRows.map(({ entry, runningBakiPoisha }) => {
                    const isReversed = entry.status === 'reversed';
                    const canReverse = entry.status === 'posted' && entry.type !== 'reversal';
                    return (
                      <tr key={entry.id} className={isReversed ? 'opacity-60 bg-slate-50/40' : ''}>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-slate-900">
                            {formatDisplayDate(entry.date, lang, settings.useBanglaDigits)}
                          </div>
                          <div className="text-xs num-mono text-slate-500">{entry.voucherNo}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {LEDGER_TYPE_LABELS[entry.type][lang]}
                          </div>
                          <div className="text-xs text-slate-500">
                            {entry.note || '—'}
                            {isReversed
                              ? ` · ${pick(lang, 'সমন্বয়কৃত', 'Reversed')}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right num font-medium text-red-600 whitespace-nowrap">
                          {entry.bakiDeltaPoisha > 0 ? fmtMoney(entry.bakiDeltaPoisha) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right num font-medium text-emerald-700 whitespace-nowrap">
                          {entry.bakiDeltaPoisha < 0
                            ? fmtMoney(Math.abs(entry.bakiDeltaPoisha))
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right num font-semibold text-slate-900 whitespace-nowrap">
                          {fmtMoney(runningBakiPoisha)}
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
                                title={pick(lang, 'সমন্বয় / বাতিল করুন', 'Reverse entry')}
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

        <ReverseEntryModal entry={reversingEntry} onClose={() => setReversingEntry(null)} />
        {renderCustomerModal()}
      </div>
    );
  }

  function renderCustomerModal() {
    return (
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingCustomer
            ? pick(lang, 'কাস্টমারের তথ্য পরিবর্তন', 'Edit Customer')
            : pick(lang, 'নতুন কাস্টমার যোগ করুন', 'Add New Customer')
        }
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {pick(lang, 'কাস্টমারের নাম *', 'Customer Name *')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={pick(lang, 'যেমন: মোঃ রফিকুল ইসলাম', 'e.g., Rafiqul Islam')}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'মোবাইল নম্বর', 'Mobile Number')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm num-mono focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'ঠিকানা / এলাকা', 'Address / Area')}
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={pick(lang, 'যেমন: চকবাজার মোড়', 'e.g., Chawkbazar')}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          {!editingCustomer && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {pick(lang, 'পূর্বের বকেয়া / প্রারম্ভিক বাকি (৳)', 'Opening Baki Balance (BDT)')}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={openingBakiText}
                  onChange={(e) => setOpeningBakiText(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {pick(lang, 'প্রারম্ভিক তারিখ', 'Opening Date')}
                </label>
                <input
                  type="date"
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {pick(lang, 'বাকির পরামর্শমূলক সীমা (ঐচ্ছিক, ৳)', 'Advisory Credit Limit (Optional, BDT)')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={creditLimitText}
              onChange={(e) => setCreditLimitText(e.target.value)}
              placeholder={pick(lang, 'যেমন: 10000', 'e.g., 10000')}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm num focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {pick(lang, 'নোট (ঐচ্ছিক)', 'Notes (Optional)')}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {formError && <p className="text-sm text-red-600">{formError}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              {pick(lang, 'বাতিল', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {saving
                ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : editingCustomer
                ? pick(lang, 'হালনাগাদ করুন', 'Update Customer')
                : pick(lang, 'সংরক্ষণ করুন', 'Save Customer')}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <div className="space-y-6">
      {/* Search, Filter Tabs, and Add Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={pick(
                lang,
                'নাম, মোবাইল বা এলাকা দিয়ে খুঁজুন...',
                'Search by name, phone, or area...'
              )}
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                ['all', pick(lang, 'সকল', 'All')],
                ['has_baki', pick(lang, 'বাকি আছে', 'Has Baki')],
                ['clear', pick(lang, 'পরিশোধিত', 'Clear')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          {pick(lang, 'নতুন কাস্টমার', 'Add Customer')}
        </button>
      </div>

      {/* Customer Directory Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>
            {pick(lang, 'মোট কাস্টমার:', 'Total Customers:')}{' '}
            <strong className="text-slate-900 num">
              {formatCount(filteredCustomers.length, lang, settings.useBanglaDigits)}
            </strong>
          </span>
          <span>
            {pick(lang, 'মোট বকেয়া:', 'Total Due:')}{' '}
            <strong className="text-red-600 num">
              {fmtMoney(filteredCustomers.reduce((s, c) => s + c.outstandingBakiPoisha, 0))}
            </strong>
          </span>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 mb-3">
              {pick(lang, 'কোনো কাস্টমার পাওয়া যায়নি।', 'No customers found.')}
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {pick(lang, 'প্রথম কাস্টমার যোগ করুন', 'Add First Customer')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{pick(lang, 'কাস্টমার', 'Customer')}</th>
                  <th className="py-3 px-4">{pick(lang, 'মোবাইল ও ঠিকানা', 'Phone & Address')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'বর্তমান বকেয়া', 'Outstanding Baki')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'অ্যাকশন', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((c) => {
                  const overLimit =
                    c.creditLimitPoisha !== undefined &&
                    c.creditLimitPoisha > 0 &&
                    c.outstandingBakiPoisha > c.creditLimitPoisha;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomerId(c.id)}
                          className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                        >
                          {c.name}
                        </button>
                        <div className="text-xs text-slate-500">
                          {pick(lang, 'শেষ লেনদেন:', 'Last activity:')}{' '}
                          {formatDisplayDate(c.lastActivityDate, lang, settings.useBanglaDigits)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="num-mono text-xs text-slate-800">{c.phone || '—'}</div>
                        <div className="text-xs text-slate-500">{c.address || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-bold num ${
                            c.outstandingBakiPoisha > 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {fmtMoney(c.outstandingBakiPoisha)}
                        </div>
                        {overLimit && (
                          <div className="text-xs text-amber-700">
                            {pick(lang, 'সীমা অতিক্রম', 'Over limit')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(c.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                          >
                            {pick(lang, 'খাতা দেখুন', 'Ledger')}
                          </button>
                          {c.outstandingBakiPoisha > 0 && (
                            <button
                              type="button"
                              onClick={() => navigate('collections', { customerId: c.id })}
                              className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                            >
                              {pick(lang, 'আদায়', 'Collect')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded-md"
                            title={pick(lang, 'তথ্য পরিবর্তন', 'Edit')}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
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

      {renderCustomerModal()}
    </div>
  );
}
