import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  FREE_FEATURES_LIST,
  PRO_FEATURES_META,
  type ProFeatureId,
} from '../licensing/licenseTypes';
import { pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate } from '../utils/dates';

const ALL_PRO_FEATURES: ProFeatureId[] = [
  'advanced_reports',
  'advanced_pdf_statements',
  'premium_backup',
  'advanced_analytics',
  'multiple_employees',
];

export function LicensePage() {
  const {
    lang,
    settings,
    licenseStatus,
    activateProLicense,
    removeProLicense,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState('');
  const [activating, setActivating] = useState(false);

  const handleActivateText = async (raw: string) => {
    if (!raw.trim()) {
      setError(
        pick(
          lang,
          'সাইন করা প্রো লাইসেন্স কী বা .dhlic ফাইল দিন।',
          'Paste a signed Pro activation key or upload a .dhlic file.'
        )
      );
      return;
    }
    setActivating(true);
    setError('');
    try {
      const next = await activateProLicense(raw);
      if (next.plan === 'pro' && next.isValid) {
        setKeyInput('');
        showToast(
          pick(lang, 'দোকান হিসাব প্রো লাইসেন্স সফলভাবে চালু হয়েছে!', 'Dokan Hisab Pro license activated!')
        );
      }
    } catch (err) {
      setError(translateErrorCode(err instanceof Error ? err.message : 'INVALID_SIGNATURE', lang));
    } finally {
      setActivating(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await handleActivateText(text);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveLicense = async () => {
    await removeProLicense();
    showToast(
      pick(
        lang,
        'প্রো লাইসেন্স সরানো হয়েছে। ফ্রি সংস্করণ যথারীতি চালু থাকবে।',
        'Pro license removed. Free edition remains permanently active.'
      ),
      'info'
    );
  };

  const isPro = licenseStatus.plan === 'pro' && licenseStatus.isValid;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Current License Status Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-500">
              {pick(lang, 'বর্তমান লাইসেন্স অবস্থা', 'Current License Status')}
            </div>
            <h2 className="text-2xl font-bold text-slate-900">
              {isPro
                ? pick(lang, 'দোকান হিসাব প্রো (সক্রিয়)', 'Dokan Hisab Pro (Active)')
                : pick(lang, 'ফ্রি সংস্করণ (চিরকাল ফ্রি)', 'Free Edition (Free Forever)')}
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              {isPro
                ? pick(
                    lang,
                    'আপনার ডিজিটালভাবে স্বাক্ষরিত প্রো লাইসেন্সটি অফলাইনে যাচাইকৃত ও সক্রিয় আছে।',
                    'Your cryptographically signed Pro license is verified offline and active.'
                  )
                : pick(
                    lang,
                    'কোনো লাইসেন্স কী বা ইন্টারনেট ছাড়াই দোকানের দৈনিক হিসাব, বাকি, বিক্রি, আদায় ও খরচের সব ফ্রি ফিচার আজীবন ব্যবহার করতে পারবেন। ভবিষ্যতে প্রো ফিচার চাইলে নিচে অফলাইন লাইসেন্স ফাইল যোগ করতে পারবেন।',
                    'All core shop accounting modules work permanently offline with no activation required. When you choose to upgrade in the future, activate a signed Pro license file below.'
                  )}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs shrink-0 space-y-1">
            <div className="text-slate-500">{pick(lang, 'এই কম্পিউটারের ডিভাইস আইডি', 'Local Installation ID')}</div>
            <div className="flex items-center gap-2">
              <span className="font-bold num-mono text-slate-900">{settings.deviceId}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(settings.deviceId);
                  showToast(pick(lang, 'ডিভাইস আইডি কপি হয়েছে।', 'Device ID copied.'), 'info');
                }}
                className="p-1 text-slate-500 hover:text-blue-600"
                title={pick(lang, 'কপি করুন', 'Copy')}
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Tamper Warning if detected */}
        {licenseStatus.tamperDetected && (
          <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>
              {translateErrorCode(licenseStatus.reason ?? 'TAMPERED_STORAGE', lang)}{' '}
              {pick(
                lang,
                'নিরাপত্তার স্বার্থে অ্যাপটি ফ্রি মোডে চালু রাখা হয়েছে—আপনার কোনো ব্যবসার হিসাব হারায়নি।',
                'The app safely fell back to Free mode—all your business records remain safe.'
              )}
            </span>
          </div>
        )}

        {/* Active Pro License Metadata */}
        {isPro && licenseStatus.payload && (
          <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap gap-6">
              <div>
                <span className="text-slate-500 block">{pick(lang, 'লাইসেন্সধারী', 'Issued To')}</span>
                <strong className="text-slate-900">{licenseStatus.payload.issuedTo}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">{pick(lang, 'লাইসেন্স আইডি', 'License ID')}</span>
                <strong className="num-mono text-slate-900">{licenseStatus.payload.licenseId}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">{pick(lang, 'ধরন', 'Type')}</span>
                <strong className="text-emerald-700">
                  {licenseStatus.payload.licenseType === 'lifetime'
                    ? pick(lang, 'আজীবন (Lifetime)', 'Lifetime License')
                    : `${pick(lang, 'বার্ষিক মেয়াদ:', 'Expires:')} ${formatDisplayDate(
                        licenseStatus.payload.expiresAt ?? '',
                        lang,
                        settings.useBanglaDigits
                      )}`}
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRemoveLicense}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {pick(lang, 'লাইসেন্স সরান', 'Remove License')}
            </button>
          </div>
        )}
      </section>

      {/* Free vs Pro Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Free Plan */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {pick(lang, 'ফ্রি প্ল্যান (স্থায়ীভাবে ফ্রি)', 'Free Plan (Permanently Free)')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(lang, 'কোনো অ্যাক্টিভেশন বা ইন্টারনেট প্রয়োজন নেই', 'No activation or internet needed')}
              </p>
            </div>
            <span className="text-xs font-semibold text-emerald-700">
              {pick(lang, 'চালু আছে', 'Included')}
            </span>
          </div>

          <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
            {FREE_FEATURES_LIST.map((item) => (
              <li key={item.en} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{lang === 'bn' ? item.bn : item.en}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Pro Plan */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {pick(lang, 'প্রো প্ল্যান (ভবিষ্যৎ বাণিজ্যিক আপগ্রেড)', 'Pro Plan (Commercial Upgrade)')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(
                  lang,
                  'বার্ষিক বা আজীবন (Lifetime) অফলাইন স্বাক্ষরিত লাইসেন্স',
                  'Annual or Lifetime offline signed license'
                )}
              </p>
            </div>
            <span className={`text-xs font-semibold ${isPro ? 'text-blue-700' : 'text-slate-500'}`}>
              {isPro ? pick(lang, 'সক্রিয়', 'Unlocked') : pick(lang, 'লক করা', 'Pro Module')}
            </span>
          </div>

          <ul className="mt-4 space-y-3">
            {ALL_PRO_FEATURES.map((fid) => {
              const meta = PRO_FEATURES_META[fid];
              const unlocked = isPro && licenseStatus.enabledFeatures.includes(fid);
              return (
                <li key={fid} className="flex items-start gap-2.5">
                  {unlocked ? (
                    <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      {lang === 'bn' ? meta.titleBn : meta.titleEn}
                    </div>
                    <div className="text-xs text-slate-500">
                      {lang === 'bn' ? meta.descBn : meta.descEn}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Offline Cryptographic License Activation */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {pick(lang, 'অফলাইন প্রো লাইসেন্স অ্যাক্টিভেশন', 'Offline Pro License Activation')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {pick(
                lang,
                'অফিশিয়াল ECDSA P-256 ডিজিটাল স্বাক্ষরযুক্ত .dhlic ফাইল আপলোড করুন অথবা অ্যাক্টিভেশন কী পেস্ট করুন। এই সফটওয়্যারে কোনো প্রাইভেট সাইনিং কী রাখা হয় না—সম্পূর্ণ পাবলিক-কী যাচাইকরণ ব্যবহার করা হয়।',
                'Import an officially signed .dhlic license file or paste a signed activation key. Verification runs 100% offline using embedded ECDSA P-256 public-key cryptography—no private signing key is ever bundled in the app.'
              )}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <textarea
            rows={3}
            value={keyInput}
            onChange={(e) => {
              setKeyInput(e.target.value);
              setError('');
            }}
            placeholder={pick(
              lang,
              'সাইন করা অ্যাক্টিভেশন কী (DHPRO1....) বা লাইসেন্স JSON এখানে পেস্ট করুন',
              'Paste signed activation key (DHPRO1....) or signed .dhlic JSON here'
            )}
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs num-mono focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={activating}
              onClick={() => handleActivateText(keyInput)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              <KeyRound className="w-4 h-4" />
              {activating
                ? pick(lang, 'স্বাক্ষর যাচাই হচ্ছে...', 'Verifying Signature...')
                : pick(lang, 'অ্যাক্টিভেশন কী যাচাই করুন', 'Verify & Activate Key')}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".dhlic,.json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={activating}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Upload className="w-4 h-4" />
              {pick(lang, '.dhlic লাইসেন্স ফাইল আপলোড করুন', 'Import .dhlic License File')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
