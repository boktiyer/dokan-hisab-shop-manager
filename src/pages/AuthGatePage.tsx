import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { pick, translateErrorCode } from '../i18n/translations';
import { InstallAppButton } from '../components/InstallAppButton';
import { getTodayISO, isValidBDPhone } from '../utils/dates';
import { parseTakaToPoisha } from '../utils/money';

type GateMode = 'unlock' | 'register' | 'recover';

export function AuthGatePage() {
  const {
    db,
    lang,
    shops,
    settings,
    updateSettings,
    unlockShopWithPin,
    registerNewShop,
    createDemoShop,
    showToast,
  } = useApp();

  const availableShops = useMemo(() => shops.filter((s) => !s.isArchived), [shops]);
  const defaultShopId =
    availableShops.find((s) => s.id === settings.activeShopId)?.id ?? availableShops[0]?.id ?? '';

  const [mode, setMode] = useState<GateMode>(availableShops.length > 0 ? 'unlock' : 'register');
  const [selectedShopId, setSelectedShopId] = useState<string>(defaultShopId);

  // Unlock state
  const [pin, setPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Registration state
  const [ownerName, setOwnerName] = useState('');
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingCashText, setOpeningCashText] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Recovery state
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetConfirmPin, setResetConfirmPin] = useState('');

  // One-time Recovery Code acknowledgment modal state (shown after register or recovery)
  const [issuedRecovery, setIssuedRecovery] = useState<{
    shopName: string;
    code: string;
    afterAction: 'enter' | 'back_to_unlock';
  } | null>(null);
  const [recoverySavedCheck, setRecoverySavedCheck] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const effectiveShopId =
    selectedShopId && availableShops.some((s) => s.id === selectedShopId)
      ? selectedShopId
      : availableShops[0]?.id ?? '';

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveShopId) return;
    if (!pin.trim()) {
      setAuthError(pick(lang, 'আপনার পিন / পাসওয়ার্ড লিখুন।', 'Enter your PIN / password.'));
      return;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const res = await unlockShopWithPin(effectiveShopId, pin);
      if (!res.ok) {
        if (res.error === 'LOCKED_OUT') {
          setAuthError(translateErrorCode('LOCKED_OUT', lang));
        } else {
          const attemptsMsg =
            res.remainingAttempts !== undefined
              ? pick(
                  lang,
                  ` (বাকি চেষ্টা: ${res.remainingAttempts})`,
                  ` (${res.remainingAttempts} attempts left)`
                )
              : '';
          setAuthError(translateErrorCode('INVALID_PIN', lang) + attemptsMsg);
        }
        setPin('');
      }
    } catch (err) {
      setAuthError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim() || !shopName.trim()) {
      setAuthError(
        pick(lang, 'মালিকের নাম ও দোকানের নাম লেখা আবশ্যক।', 'Owner name and shop name are required.')
      );
      return;
    }
    if (phone.trim() && !isValidBDPhone(phone)) {
      setAuthError(
        pick(
          lang,
          'সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
          'Enter a valid Bangladeshi phone number (e.g., 017XXXXXXXX).'
        )
      );
      return;
    }
    if (newPin.trim().length < 4) {
      setAuthError(translateErrorCode('INVALID_PIN_LENGTH', lang));
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setAuthError(pick(lang, 'দুটি পিন / পাসওয়ার্ড মেলেনি।', 'PIN / passwords do not match.'));
      return;
    }

    let openingCashPoisha = 0;
    if (openingCashText.trim()) {
      const parsed = parseTakaToPoisha(openingCashText);
      if (!parsed.ok) {
        setAuthError(
          pick(lang, 'প্রারম্ভিক নগদের সঠিক পরিমাণ লিখুন।', 'Enter a valid opening cash amount.')
        );
        return;
      }
      openingCashPoisha = parsed.poisha;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const result = await db.registerShopAccount({
        name: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        pin: newPin.trim(),
        openingCashPoisha,
        openingCashDate: getTodayISO(),
      });
      // Lock momentarily until owner confirms they wrote down the offline recovery code
      await db.lockActiveShop();
      setSelectedShopId(result.shop.id);
      setRecoverySavedCheck(false);
      setIssuedRecovery({
        shopName: result.shop.name,
        code: result.recoveryCode,
        afterAction: 'enter',
      });
      // Keep pin in state briefly so clicking "Continue to Shop" unlocks cleanly
      setPin(newPin.trim());
    } catch (err) {
      setAuthError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateDemoShop = async () => {
    setSubmitting(true);
    setAuthError('');
    try {
      const demoPin = '1234';
      const result = await createDemoShop(demoPin);
      showToast(
        pick(
          lang,
          `ডেমো দোকান "${result.shop.name}" খোলা হয়েছে (পিন: 1234)।`,
          `Demo sandbox shop "${result.shop.name}" opened (PIN: 1234).`
        ),
        'info'
      );
    } catch (err) {
      setAuthError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveShopId) return;
    if (!recoveryCodeInput.trim()) {
      setAuthError(pick(lang, 'আপনার অফলাইন রিকভারি কোড লিখুন।', 'Enter your offline recovery code.'));
      return;
    }
    if (resetNewPin.trim().length < 4) {
      setAuthError(translateErrorCode('INVALID_PIN_LENGTH', lang));
      return;
    }
    if (resetNewPin.trim() !== resetConfirmPin.trim()) {
      setAuthError(pick(lang, 'নতুন পিন দুটি মেলেনি।', 'New PIN fields do not match.'));
      return;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const { newRecoveryCode } = await db.recoverShopPinWithCode(
        effectiveShopId,
        recoveryCodeInput,
        resetNewPin.trim()
      );
      const shopObj = availableShops.find((s) => s.id === effectiveShopId);
      setRecoverySavedCheck(false);
      setIssuedRecovery({
        shopName: shopObj?.name ?? '',
        code: newRecoveryCode,
        afterAction: 'back_to_unlock',
      });
      setRecoveryCodeInput('');
      setResetNewPin('');
      setResetConfirmPin('');
    } catch (err) {
      setAuthError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueAfterRecoveryCode = async () => {
    if (!issuedRecovery) return;
    const action = issuedRecovery.afterAction;
    const targetShop = selectedShopId;
    const savedPin = pin;
    setIssuedRecovery(null);

    if (action === 'enter' && targetShop && savedPin) {
      await unlockShopWithPin(targetShop, savedPin);
    } else {
      setPin('');
      setMode('unlock');
      showToast(
        pick(lang, 'নতুন পিন সেট হয়েছে। এখন পিন দিয়ে প্রবেশ করুন।', 'New PIN saved. Unlock with your new PIN.')
      );
    }
  };

  // One-Time Offline Recovery Key Confirmation Screen
  if (issuedRecovery) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {pick(lang, 'অফলাইন রিকভারি কোড সংরক্ষণ করুন', 'Save Your Offline Recovery Code')}
              </h1>
              <p className="text-xs text-slate-500">{issuedRecovery.shopName}</p>
            </div>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">
            {pick(
              lang,
              'দোকান হিসাব সম্পূর্ণ অফলাইনে চলে—কোনো সার্ভার বা ইমেইল নেই। ভবিষ্যতে কখনো পিন ভুলে গেলে শুধু এই কোডটি দিয়েই আপনি অফলাইনে পিন রিসেট করতে পারবেন। এই কোডটি আর কখনো দেখানো হবে না।',
              'Dokan Hisab runs 100% offline with no cloud server. If you ever forget your PIN, this recovery code is the only way to reset it offline. It is shown only once.'
            )}
          </p>

          <div className="bg-slate-50 border border-slate-300 rounded-xl p-5 text-center">
            <div className="text-xs text-slate-500 mb-1.5">
              {pick(lang, 'আপনার গোপন রিকভারি কোড', 'Your Private Recovery Code')}
            </div>
            <div className="text-2xl font-bold tracking-wider num-mono text-slate-900 select-all">
              {issuedRecovery.code}
            </div>
            <div className="mt-4 flex items-center justify-center gap-2.5 no-print">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(issuedRecovery.code);
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? pick(lang, 'কপি হয়েছে', 'Copied') : pick(lang, 'কোড কপি করুন', 'Copy Code')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                {pick(lang, 'প্রিন্ট করুন', 'Print')}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer no-print">
            <input
              type="checkbox"
              checked={recoverySavedCheck}
              onChange={(e) => setRecoverySavedCheck(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
            />
            <span>
              {pick(
                lang,
                'আমি এই রিকভারি কোডটি খাতায় লিখে বা নিরাপদ স্থানে সংরক্ষণ করেছি।',
                'I have written down or safely stored this offline recovery code.'
              )}
            </span>
          </label>

          <button
            type="button"
            disabled={!recoverySavedCheck}
            onClick={handleContinueAfterRecoveryCode}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors no-print"
          >
            {pick(lang, 'দোকানে প্রবেশ করুন', 'Continue to Shop')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Minimal Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt={pick(lang, 'দোকান হিসাব', 'Dokan Hisab')}
            className="h-10 sm:h-11 w-auto object-contain shrink-0"
          />
          <div className="hidden sm:block text-xs text-slate-500 border-l border-slate-200 pl-3">
            {pick(lang, 'ওয়েব ও অফলাইন অ্যাপ অ্যাকাউন্টিং', 'Web & Offline App Accounting')}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <InstallAppButton />
          <button
            type="button"
            onClick={() => updateSettings({ language: lang === 'bn' ? 'en' : 'bn' })}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
          >
            {lang === 'bn' ? 'English' : 'বাংলা'}
          </button>
        </div>
      </header>

      {/* Main Auth / Setup Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Side: Offline Security & Commercial Free Notice */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
                <ShieldCheck className="w-4 h-4" />
                {pick(lang, '১০০% অফলাইন · ফ্রি সংস্করণ', '100% Offline · Free Edition')}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 leading-snug">
                {pick(
                  lang,
                  'প্রতিটি দোকানের জন্য আলাদা নিরাপদ হিসাব খাতা',
                  'Isolated Local Accounting for Independent Shops'
                )}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {pick(
                  lang,
                  'কোনো ইন্টারনেট, ক্লাউড বা অনলাইন রেজিস্ট্রেশন ছাড়াই আপনার মোবাইল বা কম্পিউটারে দোকানের হিসাব রাখুন। প্রতিটি দোকানের ডেটাবেস সম্পূর্ণ আলাদা এবং পিন দিয়ে সুরক্ষিত।',
                  'Manage daily sales, baki, collections, and expenses completely offline on your phone or computer. Every shop has its own isolated local database protected by a local PIN.'
                )}
              </p>

              <ul className="space-y-2 pt-2 text-xs text-slate-600">
                <li className="flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    {pick(
                      lang,
                      'এক দোকানের ডেটা অন্য দোকান কখনো দেখতে পারবে না',
                      'Strict per-shop database isolation prevents cross-shop access'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    {pick(
                      lang,
                      'পিন এনক্রিপ্টেড হ্যাশ হিসেবে সংরক্ষিত + অফলাইন রিকভারি কোড',
                      'PINs stored as salted PBKDF2 hashes with offline recovery codes'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Store className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    {pick(
                      lang,
                      'মৌলিক সব ফিচার চিরকাল ফ্রি — কোনো লাইসেন্স কী ছাড়াই ব্যবহারযোগ্য',
                      'Core shop accounting features are free forever—no license required'
                    )}
                  </span>
                </li>
              </ul>
            </div>

            {/* Optional Isolated Demo Sandbox Trigger (never permanent business data) */}
            <div className="mt-6 pt-4 border-t border-slate-100">
              <p className="text-xs text-slate-500 mb-2">
                {pick(
                  lang,
                  'সফটওয়্যারটি আগে পরখ করে দেখতে চান?',
                  'Want to explore with sample data first?'
                )}
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCreateDemoShop}
                className="w-full py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                {pick(
                  lang,
                  'নমুনা (ডেমো) দোকান তৈরি করে দেখুন (পিন: 1234)',
                  'Launch Isolated Demo Sandbox Shop (PIN: 1234)'
                )}
              </button>
            </div>
          </section>

          {/* Right Side: Interactive Mode Tabs (Unlock / Create Shop / Offline PIN Recovery) */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            {/* Mode Switcher */}
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              {availableShops.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('unlock');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'unlock'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pick(lang, 'দোকান আনলক করুন', 'Unlock Shop')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setAuthError('');
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pick(lang, '+ নতুন দোকান অ্যাকাউন্ট', '+ New Shop Account')}
              </button>
              {availableShops.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('recover');
                    setAuthError('');
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'recover'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pick(lang, 'পিন রিকভারি', 'Recover PIN')}
                </button>
              )}
            </div>

            {/* MODE 1: UNLOCK EXISTING SHOP */}
            {mode === 'unlock' && availableShops.length > 0 && (
              <form onSubmit={handleUnlock} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {pick(lang, 'দোকান নির্বাচন করুন', 'Select Local Shop Profile')}
                  </label>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {availableShops.map((shop) => {
                      const selected = shop.id === effectiveShopId;
                      return (
                        <button
                          key={shop.id}
                          type="button"
                          onClick={() => {
                            setSelectedShopId(shop.id);
                            setAuthError('');
                          }}
                          className={`w-full p-3 rounded-lg border text-left flex items-center justify-between gap-3 transition-colors ${
                            selected
                              ? 'border-blue-600 bg-blue-50/50'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {shop.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {shop.ownerName}
                              {shop.phone ? ` · ${shop.phone}` : ''}
                            </div>
                          </div>
                          <Lock
                            className={`w-4 h-4 shrink-0 ${
                              selected ? 'text-blue-600' : 'text-slate-400'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    {pick(lang, 'দোকানের পিন / পাসওয়ার্ড *', 'Shop PIN / Password *')}
                  </label>
                  <input
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder={pick(lang, 'আপনার পিন লিখুন', 'Enter your PIN')}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base num-mono focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    autoFocus
                  />
                </div>

                {authError && <p className="text-sm text-red-600">{authError}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {submitting
                    ? pick(lang, 'যাচাই হচ্ছে...', 'Verifying...')
                    : pick(lang, 'দোকান খুলুন', 'Unlock & Open Shop')}
                </button>
              </form>
            )}

            {/* MODE 2: REGISTER NEW LOCAL SHOP ACCOUNT */}
            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'আপনার নাম (মালিক) *', 'Your Name (Owner) *')}
                    </label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder={pick(lang, 'যেমন: মোঃ আব্দুল করিম', 'e.g., Abdul Karim')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'দোকানের নাম *', 'Shop Name *')}
                    </label>
                    <input
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder={pick(lang, 'যেমন: মেসার্স করিম স্টোর', 'e.g., M/S Karim Store')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'মোবাইল নম্বর', 'Mobile Number')}
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'প্রারম্ভিক হাতে নগদ (ঐচ্ছিক, ৳)', 'Opening Cash (Optional, BDT)')}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={openingCashText}
                      onChange={(e) => setOpeningCashText(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'দোকানের ঠিকানা (ঐচ্ছিক)', 'Shop Address (Optional)')}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={pick(lang, 'যেমন: চকবাজার, চট্টগ্রাম', 'e.g., Chawkbazar, Chattogram')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'লোকাল পিন / পাসওয়ার্ড * (কমপক্ষে ৪ অক্ষর)', 'Local PIN / Password * (min 4)')}
                    </label>
                    <input
                      type="password"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder="••••"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'পিন / পাসওয়ার্ড নিশ্চিত করুন *', 'Confirm PIN / Password *')}
                    </label>
                    <input
                      type="password"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder="••••"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {authError && <p className="text-sm text-red-600">{authError}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {submitting
                    ? pick(lang, 'আলাদা ডেটাবেস তৈরি হচ্ছে...', 'Creating Isolated Database...')
                    : pick(lang, 'লোকাল দোকান অ্যাকাউন্ট তৈরি করুন', 'Create Local Shop Account')}
                </button>
              </form>
            )}

            {/* MODE 3: OFFLINE PIN RECOVERY */}
            {mode === 'recover' && availableShops.length > 0 && (
              <form onSubmit={handleRecoverPin} className="space-y-4">
                <p className="text-xs text-slate-600">
                  {pick(
                    lang,
                    'অ্যাকাউন্ট তৈরির সময় প্রাপ্ত অফলাইন রিকভারি কোডটি (DH-XXXX-XXXX-XXXX) দিয়ে ইন্টারনেট ছাড়াই নতুন পিন সেট করুন।',
                    'Reset your PIN completely offline using the Recovery Code (DH-XXXX-XXXX-XXXX) issued when you created this shop.'
                  )}
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'দোকান নির্বাচন করুন', 'Select Shop')}
                  </label>
                  <select
                    value={effectiveShopId}
                    onChange={(e) => setSelectedShopId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {availableShops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.ownerName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'অফলাইন রিকভারি কোড *', 'Offline Recovery Code *')}
                  </label>
                  <input
                    type="text"
                    value={recoveryCodeInput}
                    onChange={(e) => setRecoveryCodeInput(e.target.value)}
                    placeholder="DH-XXXX-XXXX-XXXX"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase num-mono focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'নতুন পিন / পাসওয়ার্ড *', 'New PIN / Password *')}
                    </label>
                    <input
                      type="password"
                      value={resetNewPin}
                      onChange={(e) => setResetNewPin(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {pick(lang, 'নতুন পিন নিশ্চিত করুন *', 'Confirm New PIN *')}
                    </label>
                    <input
                      type="password"
                      value={resetConfirmPin}
                      onChange={(e) => setResetConfirmPin(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {authError && <p className="text-sm text-red-600">{authError}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {submitting
                    ? pick(lang, 'যাচাই হচ্ছে...', 'Verifying...')
                    : pick(lang, 'পিন রিসেট করুন', 'Reset PIN Offline')}
                </button>
              </form>
            )}
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-center text-xs text-slate-500 no-print">
        <span>{pick(lang, 'ডেভেলপার:', 'Developed by')} </span>
        <a
          href="https://boktiyer-hossen-portfolio.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
        >
          Boktiyer Hossen
        </a>
      </footer>
    </div>
  );
}
