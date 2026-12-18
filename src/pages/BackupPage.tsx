import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, HardDrive, Lock, ShieldCheck, Upload } from 'lucide-react';
import type { ShopBackupPayload } from '../types/accounting';
import { useApp } from '../context/AppContext';
import {
  decryptTextWithPassphrase,
  encryptTextWithPassphrase,
  type EncryptedEnvelope,
} from '../security/crypto';
import { pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate, formatDisplayTime, getTodayISO } from '../utils/dates';
import { formatCount } from '../utils/money';

export function BackupPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    diagnostics,
    canUsePro,
    navigate,
    refreshData,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasProBackup = canUsePro('premium_backup');

  const [exporting, setExporting] = useState(false);
  const [encryptPassphrase, setEncryptPassphrase] = useState('');
  const [pendingRestore, setPendingRestore] = useState<ShopBackupPayload | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = useState<EncryptedEnvelope | null>(null);
  const [decryptPassphrase, setDecryptPassphrase] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);

  const handleExportStandard = async () => {
    if (!activeShop) return;
    setExporting(true);
    try {
      const payload = await db.exportShopBackup(activeShop.id);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = activeShop.id.replace(/[^a-zA-Z0-9_-]/g, '');
      a.download = `dokan-hisab-${safeName}-${getTodayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await refreshData();
      showToast(
        pick(
          lang,
          `"${activeShop.name}"-এর লোকাল ব্যাকআপ ডাউনলোড হয়েছে।`,
          `Local backup for "${activeShop.name}" downloaded.`
        )
      );
    } catch (err) {
      showToast(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportEncrypted = async () => {
    if (!activeShop || !hasProBackup) return;
    if (encryptPassphrase.trim().length < 6) {
      showToast(
        pick(lang, 'এনক্রিপ্টেড ব্যাকআপের জন্য কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।', 'Enter a passphrase of at least 6 characters.'),
        'error'
      );
      return;
    }
    setExporting(true);
    try {
      const payload = await db.exportShopBackup(activeShop.id);
      const envelope = await encryptTextWithPassphrase(
        JSON.stringify(payload),
        encryptPassphrase.trim()
      );
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = activeShop.id.replace(/[^a-zA-Z0-9_-]/g, '');
      a.download = `dokan-hisab-encrypted-${safeName}-${getTodayISO()}.dhbak`;
      a.click();
      URL.revokeObjectURL(url);
      setEncryptPassphrase('');
      await refreshData();
      showToast(
        pick(lang, 'AES-256 এনক্রিপ্টেড ব্যাকআপ ডাউনলোড হয়েছে।', 'AES-256 encrypted backup downloaded.')
      );
    } catch (err) {
      showToast(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRestoreError('');
    setPendingRestore(null);
    setPendingEncrypted(null);
    setDecryptPassphrase('');
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ShopBackupPayload & EncryptedEnvelope>;

      if (parsed.format === 'dokan-hisab-encrypted-backup-v1') {
        setPendingEncrypted(parsed as EncryptedEnvelope);
        return;
      }

      if (
        !parsed ||
        parsed.appName !== 'Dokan Hisab' ||
        parsed.scope !== 'single_shop_isolated' ||
        !parsed.data ||
        !Array.isArray(parsed.data.ledgerEntries)
      ) {
        setRestoreError(
          pick(
            lang,
            'সঠিক দোকান হিসাব একক-দোকান ব্যাকআপ ফাইল নির্বাচন করুন।',
            'Select a valid Dokan Hisab isolated shop backup file.'
          )
        );
        return;
      }
      setPendingRestore(parsed as ShopBackupPayload);
    } catch {
      setRestoreError(
        pick(lang, 'ফাইলটি পড়া যায়নি বা সঠিক JSON নয়।', 'Could not parse backup file.')
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDecryptEnvelope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setRestoreError('');
    try {
      const plain = await decryptTextWithPassphrase(pendingEncrypted, decryptPassphrase.trim());
      const payload = JSON.parse(plain) as ShopBackupPayload;
      setPendingEncrypted(null);
      setDecryptPassphrase('');
      setPendingRestore(payload);
    } catch {
      setRestoreError(
        pick(lang, 'পাসওয়ার্ড সঠিক নয় বা এনক্রিপ্টেড ফাইল ক্ষতিগ্রস্ত।', 'Wrong passphrase or corrupted encrypted backup.')
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !activeShop) return;
    setRestoring(true);
    setRestoreError('');
    try {
      await db.restoreShopBackup(activeShop.id, pendingRestore);
      await refreshData();
      setPendingRestore(null);
      showToast(
        pick(
          lang,
          `"${activeShop.name}"-এর হিসাব সফলভাবে রিস্টোর হয়েছে।`,
          `Backup restored cleanly into "${activeShop.name}".`
        )
      );
    } catch (err) {
      setRestoreError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Isolated Local Database Overview */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-start gap-3">
          <HardDrive className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'একক দোকানের বিচ্ছিন্ন ব্যাকআপ ও সুরক্ষা', 'Isolated Per-Shop Local Backup')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {pick(
                lang,
                `এই ব্যাকআপে কেবল "${activeShop?.name ?? ''}" দোকানের ডেটা অন্তর্ভুক্ত থাকবে—অন্য কোনো দোকানের তথ্য কখনোই মিশ্রিত হবে না।`,
                `This backup is strictly isolated to "${activeShop?.name ?? ''}"—data from other shop profiles on this PC is never mixed.`
              )}
            </p>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'ডেটাবেস নেমস্পেস', 'Isolated Namespace')}</div>
                <div className="font-semibold text-slate-900 mt-0.5 text-[11px] num-mono truncate">
                  {diagnostics?.activeShopNamespace ?? '—'}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'স্কিমা ভার্সন', 'Schema Version')}</div>
                <div className="font-bold text-slate-900 num mt-0.5">
                  v{diagnostics?.schemaVersion ?? 2}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'এই দোকানের কাস্টমার', 'Shop Customers')}</div>
                <div className="font-bold text-slate-900 num mt-0.5">
                  {formatCount(diagnostics?.customersCount ?? 0, lang, settings.useBanglaDigits)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-xs text-slate-500">{pick(lang, 'খাতার এন্ট্রি', 'Ledger Entries')}</div>
                <div className="font-bold text-slate-900 num mt-0.5">
                  {formatCount(diagnostics?.ledgerEntriesCount ?? 0, lang, settings.useBanglaDigits)}
                </div>
              </div>
            </div>

            <div className="mt-3 text-xs text-slate-500">
              {pick(lang, 'সর্বশেষ ব্যাকআপ:', 'Last Backup:')}{' '}
              <strong className="text-slate-700">
                {settings.lastBackupAt
                  ? `${formatDisplayDate(settings.lastBackupAt, lang, settings.useBanglaDigits)} · ${formatDisplayTime(settings.lastBackupAt, lang, settings.useBanglaDigits)}`
                  : pick(lang, 'এখনো নেওয়া হয়নি', 'Not taken yet')}
              </strong>
            </div>
          </div>
        </div>
      </section>

      {/* Standard Free Backup + Restore */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {pick(lang, 'স্ট্যান্ডার্ড ব্যাকআপ (ফ্রি)', 'Standard Verified Backup (Free)')}
            </h3>
            <p className="text-sm text-slate-600 mt-1.5">
              {pick(
                lang,
                'SHA-256 চেকসামসহ বর্তমান দোকানের সকল কাস্টমার, বাকি, বিক্রি ও খরচের ব্যাকআপ ডাউনলোড করুন।',
                'Export a SHA-256 verified JSON snapshot of the active shop’s customers, sales, baki, and expenses.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportStandard}
            disabled={exporting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            {exporting
              ? pick(lang, 'তৈরি হচ্ছে...', 'Exporting...')
              : pick(lang, 'ব্যাকআপ ফাইল ডাউনলোড করুন', 'Download Backup (.json)')}
          </button>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {pick(lang, 'ব্যাকআপ থেকে রিস্টোর করুন', 'Restore Shop Backup')}
            </h3>
            <p className="text-sm text-slate-600 mt-1.5">
              {pick(
                lang,
                'আগে সংরক্ষিত .json বা এনক্রিপ্টেড .dhbak ব্যাকআপ ফাইল নির্বাচন করে বর্তমান দোকানে রিস্টোর করুন।',
                'Select a saved .json or encrypted .dhbak backup file to restore into this shop.'
              )}
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.dhbak,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <Upload className="w-4 h-4" />
              {pick(lang, 'ব্যাকআপ ফাইল বাছাই করুন', 'Choose Backup File')}
            </button>
            {restoreError && <p className="text-sm text-red-600 mt-2">{restoreError}</p>}
          </div>
        </section>
      </div>

      {/* Pro Feature: AES-256 Encrypted Password-Protected Backup */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {hasProBackup ? (
              <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
            )}
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {pick(
                  lang,
                  'পাসওয়ার্ড-সুরক্ষিত AES-256 এনক্রিপ্টেড ব্যাকআপ (প্রো — ফ্রি)',
                  'AES-256 Encrypted Password-Protected Backup (Pro — Free)'
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(
                  lang,
                  'পেনড্রাইভ বা অন্য ড্রাইভে ব্যাকআপ রাখলেও পাসওয়ার্ড ছাড়া কেউ হিসাব পড়তে পারবে না।',
                  'Encrypt backup files with AES-256-GCM so USB or external drive copies remain private.'
                )}
              </p>
            </div>
          </div>

          {!hasProBackup && (
            <button
              type="button"
              onClick={() => navigate('license')}
              className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap"
            >
              {pick(lang, 'প্রো লাইসেন্স দেখুন', 'View Pro License')}
            </button>
          )}
        </div>

        {hasProBackup && (
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={encryptPassphrase}
              onChange={(e) => setEncryptPassphrase(e.target.value)}
              placeholder={pick(lang, 'ব্যাকআপ এনক্রিপশন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'Encryption passphrase (min 6 chars)')}
              className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportEncrypted}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {pick(lang, 'এনক্রিপ্টেড ব্যাকআপ (.dhbak)', 'Export Encrypted (.dhbak)')}
            </button>
          </div>
        )}
      </section>

      {/* Decrypt Prompt if Encrypted File Selected */}
      {pendingEncrypted && (
        <section className="bg-blue-50 border border-blue-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-blue-950">
            {pick(lang, 'এনক্রিপ্টেড ব্যাকআপ আনলক করুন', 'Decrypt Protected Backup')}
          </h3>
          <form onSubmit={handleDecryptEnvelope} className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={decryptPassphrase}
              onChange={(e) => setDecryptPassphrase(e.target.value)}
              placeholder={pick(lang, 'ব্যাকআপের পাসওয়ার্ড লিখুন', 'Enter backup passphrase')}
              className="flex-1 rounded-lg border border-blue-300 bg-white px-3.5 py-2 text-sm"
              autoFocus
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {pick(lang, 'ডিক্রিপ্ট করুন', 'Unlock Backup')}
            </button>
          </form>
        </section>
      )}

      {/* Restore Preview & Confirmation */}
      {pendingRestore && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                {pick(lang, 'রিস্টোর নিশ্চিত করুন', 'Confirm Isolated Shop Restore')}
              </h3>
              <p className="text-xs text-amber-900 mt-1">
                {pick(
                  lang,
                  `এটি কেবল "${activeShop?.name ?? ''}"-এর বর্তমান ডেটা প্রতিস্থাপন করবে। অন্য দোকানগুলোর ডেটা অক্ষত থাকবে।`,
                  `This replaces records ONLY inside "${activeShop?.name ?? ''}". Other shops remain untouched.`
                )}
              </p>
            </div>
          </div>

          <div className="bg-white border border-amber-200 rounded-lg p-3.5 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-slate-500 block">{pick(lang, 'মূল দোকান', 'Source Shop')}</span>
              <strong className="text-slate-900">{pendingRestore.shop.name}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">{pick(lang, 'ব্যাকআপ তারিখ', 'Exported At')}</span>
              <strong className="text-slate-900">
                {formatDisplayDate(pendingRestore.exportedAt, lang, settings.useBanglaDigits)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">{pick(lang, 'কাস্টমার', 'Customers')}</span>
              <strong className="text-slate-900 num">{pendingRestore.data.customers.length}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">{pick(lang, 'খাতার এন্ট্রি', 'Ledger Entries')}</span>
              <strong className="text-slate-900 num">
                {pendingRestore.data.ledgerEntries.length}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleConfirmRestore}
              disabled={restoring}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              {restoring
                ? pick(lang, 'রিস্টোর হচ্ছে...', 'Restoring...')
                : pick(lang, 'হ্যাঁ, রিস্টোর করুন', 'Yes, Restore Now')}
            </button>
            <button
              type="button"
              onClick={() => setPendingRestore(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              {pick(lang, 'বাতিল', 'Cancel')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
