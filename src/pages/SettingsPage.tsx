import React, { useState } from 'react';
import { Check, Copy, Database, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { WhatsAppTemplateId } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate } from '../utils/dates';

export function SettingsPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    diagnostics,
    licenseStatus,
    updateSettings,
    navigate,
    showToast,
  } = useApp();

  // Change PIN form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [changingPin, setChangingPin] = useState(false);

  // Regenerate Offline Recovery Code form
  const [recVerifyPin, setRecVerifyPin] = useState('');
  const [recError, setRecError] = useState('');
  const [freshRecoveryCode, setFreshRecoveryCode] = useState<string | null>(null);
  const [copiedRec, setCopiedRec] = useState(false);

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    if (newPin.trim().length < 4) {
      setPinError(translateErrorCode('INVALID_PIN_LENGTH', lang));
      return;
    }
    if (newPin.trim() !== confirmNewPin.trim()) {
      setPinError(pick(lang, 'নতুন পিন দুটি মেলেনি।', 'New PIN fields do not match.'));
      return;
    }

    setChangingPin(true);
    setPinError('');
    try {
      await db.changeShopPin(activeShop.id, currentPin, newPin.trim());
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      showToast(pick(lang, 'দোকানের পিন নিরাপদে পরিবর্তন হয়েছে।', 'Shop PIN updated securely.'));
    } catch (err) {
      setPinError(translateErrorCode(err instanceof Error ? err.message : 'INVALID_PIN', lang));
    } finally {
      setChangingPin(false);
    }
  };

  const handleRegenerateRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    setRecError('');
    try {
      const { newRecoveryCode } = await db.regenerateRecoveryCode(activeShop.id, recVerifyPin);
      setFreshRecoveryCode(newRecoveryCode);
      setRecVerifyPin('');
      showToast(
        pick(
          lang,
          'নতুন অফলাইন রিকভারি কোড তৈরি হয়েছে। আগের কোডটি বাতিল হয়েছে।',
          'Fresh offline recovery code issued. Previous code invalidated.'
        ),
        'info'
      );
    } catch (err) {
      setRecError(translateErrorCode(err instanceof Error ? err.message : 'INVALID_PIN', lang));
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Language & Formatting */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <h2 className="text-base font-semibold text-slate-900">
          {pick(lang, 'ভাষা ও সংখ্যা প্রদর্শন', 'Language & Currency Formatting')}
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="text-sm font-medium text-slate-900">
              {pick(lang, 'অ্যাপের ভাষা', 'Application Language')}
            </div>
            <div className="text-xs text-slate-500">
              {pick(
                lang,
                'ডিফল্ট ভাষা বাংলা, প্রয়োজনে ইংরেজি চালু করতে পারবেন',
                'Bangla default, with English option'
              )}
            </div>
          </div>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => updateSettings({ language: 'bn' })}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md ${
                settings.language === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ language: 'en' })}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md ${
                settings.language === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900">
              {pick(lang, 'বাংলা সংখ্যায় টাকা দেখান (৳১২,৫০০)', 'Show Bangla Numerals in Bangla Mode')}
            </div>
            <div className="text-xs text-slate-500">
              {pick(
                lang,
                'বন্ধ করলে বাংলা ভাষাতেও ইংরেজি সংখ্যা (৳12,500) দেখাবে',
                'Disable to use Latin digits (0–9) even when UI is in Bangla'
              )}
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.useBanglaDigits}
            onChange={(e) => updateSettings({ useBanglaDigits: e.target.checked })}
            className="w-5 h-5 accent-blue-600 rounded"
          />
        </label>

        <label className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900">
              {pick(lang, 'সবসময় পয়সা (.০০) দেখান', 'Always Display Poisha (.00)')}
            </div>
            <div className="text-xs text-slate-500">
              {pick(
                lang,
                'ভেতরে সব হিসাব পূর্ণসংখ্যা পয়সায় সংরক্ষিত থাকে; পয়সা থাকলে সবসময়ই দেখাবে।',
                'Internally all amounts are stored as exact integer poisha; non-zero poisha is always shown.'
              )}
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.alwaysShowPoisha}
            onChange={(e) => updateSettings({ alwaysShowPoisha: e.target.checked })}
            className="w-5 h-5 accent-blue-600 rounded"
          />
        </label>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900">
              {pick(lang, 'ডিফল্ট হোয়াটসঅ্যাপ রিমাইন্ডার টেমপ্লেট', 'Default WhatsApp Reminder Template')}
            </div>
            <div className="text-xs text-slate-500">
              {pick(
                lang,
                'অফলাইন রিমাইন্ডার পেজে প্রথমে কোন টেমপ্লেট খুলবে',
                'Initial template selected on the reminder screen'
              )}
            </div>
          </div>
          <select
            value={settings.defaultWhatsappTemplate}
            onChange={(e) =>
              updateSettings({ defaultWhatsappTemplate: e.target.value as WhatsAppTemplateId })
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="polite">{pick(lang, 'বিনীত অনুরোধ', 'Polite Reminder')}</option>
            <option value="firm">{pick(lang, 'দ্রুত পরিশোধ', 'Firm Reminder')}</option>
            <option value="detailed">{pick(lang, 'বিস্তারিত হিসাব', 'Mini Statement')}</option>
          </select>
        </div>
      </section>

      {/* Local PIN Security & Offline Recovery */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Lock className="w-5 h-5 text-blue-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'লোকাল পিন ও অফলাইন রিকভারি নিরাপত্তা', 'Local PIN & Offline Recovery')}
            </h2>
            <p className="text-xs text-slate-500">
              {activeShop?.name} ·{' '}
              {pick(
                lang,
                'পিন কখনো প্লেইন টেক্সটে সংরক্ষিত হয় না (PBKDF2-SHA256 হ্যাশ)।',
                'PINs are never stored in plain text (salted PBKDF2-SHA256 hash).'
              )}
            </p>
          </div>
        </div>

        {/* Change PIN Form */}
        <form onSubmit={handleChangePin} className="space-y-3 pb-5 border-b border-slate-100">
          <div className="text-sm font-medium text-slate-800">
            {pick(lang, 'দোকানের পিন / পাসওয়ার্ড পরিবর্তন করুন', 'Change Shop PIN / Password')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              placeholder={pick(lang, 'বর্তমান পিন', 'Current PIN')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono"
            />
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder={pick(lang, 'নতুন পিন (কমপক্ষে ৪)', 'New PIN (min 4)')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono"
            />
            <input
              type="password"
              value={confirmNewPin}
              onChange={(e) => setConfirmNewPin(e.target.value)}
              placeholder={pick(lang, 'নতুন পিন নিশ্চিত করুন', 'Confirm New PIN')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono"
            />
          </div>
          {pinError && <p className="text-xs text-red-600">{pinError}</p>}
          <button
            type="submit"
            disabled={changingPin}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
          >
            {changingPin
              ? pick(lang, 'হালনাগাদ হচ্ছে...', 'Updating...')
              : pick(lang, 'নতুন পিন সংরক্ষণ করুন', 'Update PIN')}
          </button>
        </form>

        {/* Regenerate Offline Recovery Code */}
        <div className="space-y-3">
          <div className="text-sm font-medium text-slate-800">
            {pick(lang, 'নতুন অফলাইন রিকভারি কোড তৈরি করুন', 'Regenerate Offline Recovery Code')}
          </div>
          <p className="text-xs text-slate-500">
            {pick(
              lang,
              'আগের রিকভারি কোড হারিয়ে গেলে বর্তমান পিন দিয়ে নতুন রিকভারি কোড তৈরি করতে পারবেন।',
              'If you lost your printed recovery code, enter your current PIN to issue a fresh one.'
            )}
          </p>
          <form onSubmit={handleRegenerateRecovery} className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              value={recVerifyPin}
              onChange={(e) => setRecVerifyPin(e.target.value)}
              placeholder={pick(lang, 'বর্তমান পিন লিখুন', 'Enter current PIN')}
              className="sm:w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {pick(lang, 'নতুন রিকভারি কোড তৈরি করুন', 'Generate Fresh Code')}
            </button>
          </form>
          {recError && <p className="text-xs text-red-600">{recError}</p>}

          {freshRecoveryCode && (
            <div className="p-4 bg-slate-50 border border-slate-300 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">
                  {pick(lang, 'নতুন অফলাইন রিকভারি কোড (লিখে রাখুন):', 'New Recovery Code (save now):')}
                </div>
                <div className="text-lg font-bold num-mono text-slate-900 select-all">
                  {freshRecoveryCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(freshRecoveryCode);
                  setCopiedRec(true);
                  window.setTimeout(() => setCopiedRec(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                {copiedRec ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRec ? pick(lang, 'কপি হয়েছে', 'Copied') : pick(lang, 'কপি করুন', 'Copy')}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Database Isolation, Migrations & License Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              {pick(lang, 'ডেটাবেস আইসোলেশন ও মাইগ্রেশন ইতিহাস', 'Database Isolation & Migrations')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('license')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {licenseStatus.plan === 'pro' && licenseStatus.isValid
              ? pick(lang, 'প্রো লাইসেন্স', 'Pro License')
              : pick(lang, 'ফ্রি সংস্করণ', 'Free Edition')}
          </button>
        </div>

        <div className="text-xs text-slate-600 space-y-1">
          <div>
            {pick(lang, 'ইঞ্জিন:', 'Engine:')}{' '}
            <strong className="num-mono text-slate-900">
              {diagnostics?.engine === 'electron-sqlite'
                ? 'Electron Main-Process SQLite (Per-Shop Files)'
                : 'Isolated IndexedDB (Electron SQLite IPC Ready)'}
            </strong>
          </div>
          <div>
            {pick(lang, 'সক্রিয় দোকানের ডেটাবেস:', 'Active Shop Namespace:')}{' '}
            <strong className="num-mono text-slate-900">
              {diagnostics?.activeShopNamespace ?? '—'}
            </strong>
          </div>
        </div>

        {diagnostics && diagnostics.migrations.length > 0 && (
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
            {diagnostics.migrations.map((m) => (
              <div key={m.version} className="px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="num-mono text-slate-800">
                  v{m.version} · {m.name}
                </span>
                <span className="text-slate-500">
                  {formatDisplayDate(m.appliedAt, lang, settings.useBanglaDigits)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
