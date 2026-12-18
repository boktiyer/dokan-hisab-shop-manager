import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { LedgerEntry } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { LEDGER_TYPE_LABELS, pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate } from '../utils/dates';
import { Modal } from './Modal';

interface ReverseEntryModalProps {
  entry: LedgerEntry | null;
  onClose: () => void;
}

export function ReverseEntryModal({ entry, onClose }: ReverseEntryModalProps) {
  const { db, activeShop, lang, settings, fmtMoney, refreshData, showToast } = useApp();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (!reason.trim()) {
      setError(
        pick(
          lang,
          'এন্ট্রি বাতিল/সমন্বয়ের কারণ লেখা বাধ্যতামূলক।',
          'Please enter a reason for reversing this entry.'
        )
      );
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await db.reverseEntry({
        shopId: activeShop.id,
        entryId: entry.id,
        reason: reason.trim(),
      });
      await refreshData();
      showToast(
        pick(
          lang,
          `ভাউচার ${entry.voucherNo} সফলভাবে সমন্বয় (বাতিল) করা হয়েছে।`,
          `Voucher ${entry.voucherNo} reversed with an audit entry.`
        ),
        'success'
      );
      setReason('');
      onClose();
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UNKNOWN';
      setError(translateErrorCode(code, lang));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title={pick(lang, 'লেনদেন সমন্বয় / বাতিল করুন', 'Reverse Financial Entry')}
      subtitle={pick(
        lang,
        'আর্থিক হিসাবের স্বচ্ছতার জন্য কোনো লেনদেন গোপনে মুছে ফেলা হয় না। পরিবর্তে একটি বিপরীত সমন্বয় এন্ট্রি যুক্ত হবে।',
        'For audit safety, financial records are never silently deleted. An offsetting reversal entry will be posted.'
      )}
    >
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-5 space-y-2 text-sm">
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">{pick(lang, 'ভাউচার নং', 'Voucher No')}</span>
          <span className="font-medium num-mono text-slate-900">{entry.voucherNo}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">{pick(lang, 'ধরণ', 'Type')}</span>
          <span className="font-medium text-slate-900">{LEDGER_TYPE_LABELS[entry.type][lang]}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">{pick(lang, 'তারিখ', 'Date')}</span>
          <span className="text-slate-900">
            {formatDisplayDate(entry.date, lang, settings.useBanglaDigits)}
          </span>
        </div>
        {entry.customerNameSnapshot && (
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">{pick(lang, 'কাস্টমার', 'Customer')}</span>
            <span className="font-medium text-slate-900">{entry.customerNameSnapshot}</span>
          </div>
        )}
        <div className="flex justify-between gap-4 pt-2 border-t border-slate-200">
          <span className="text-slate-600 font-medium">{pick(lang, 'টাকার পরিমাণ', 'Amount')}</span>
          <span className="font-semibold num text-slate-900">{fmtMoney(entry.totalPoisha)}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            {pick(lang, 'বাতিল / সমন্বয়ের কারণ *', 'Reason for Reversal *')}
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={pick(
              lang,
              'যেমন: ভুল অঙ্ক লেখা হয়েছে, ভুল কাস্টমার নির্বাচন করা হয়েছে',
              'e.g., Wrong amount entered, selected wrong customer'
            )}
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            autoFocus
          />
          {error && <p className="text-sm text-red-600 mt-1.5">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            {pick(lang, 'ফিরে যান', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            {submitting
              ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Processing...')
              : pick(lang, 'সমন্বয় নিশ্চিত করুন', 'Confirm Reversal')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
