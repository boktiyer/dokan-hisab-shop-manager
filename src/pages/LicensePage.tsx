import React from 'react';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  ALL_PRO_FEATURES,
  FREE_FEATURES_LIST,
  PRO_FEATURES_META,
} from '../licensing/licenseTypes';
import { pick } from '../i18n/translations';

export function LicensePage() {
  const { lang, settings, showToast } = useApp();

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Permanently Free All-Inclusive Status Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              {pick(lang, 'সবার জন্য সম্পূর্ণ ফ্রি · কোনো কী লাগবে না', 'Completely Free for Everyone · No Key Needed')}
            </div>
            <h2 className="text-2xl font-bold text-slate-900">
              {pick(
                lang,
                'দোকান হিসাব — ১০০% ফ্রি (সব প্রো ফিচার চালু)',
                'Dokan Hisab — 100% Free (All Pro Features Active)'
              )}
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              {pick(
                lang,
                'কোনো লাইসেন্স কী, রেজিস্ট্রেশন বা মাসিক সাবস্ক্রিপশন ছাড়াই দোকান হিসাবের সাধারণ ও প্রো—সব ফিচার আজীবন সবার জন্য সম্পূর্ণ ফ্রি। আপনার দোকানের সব হিসাব অফলাইনে নিরাপদভাবে সংরক্ষিত থাকবে।',
                'All core and Pro features in Dokan Hisab are permanently unlocked and free for everyone—no license key, registration, or subscription required.'
              )}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs shrink-0 space-y-1">
            <div className="text-slate-500">
              {pick(lang, 'এই ডিভাইসের আইডি', 'Local Installation ID')}
            </div>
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
      </section>

      {/* Core + Pro Features (Both Permanently Unlocked) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Core Free Features */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {pick(lang, 'দৈনিক হিসাবের সব ফ্রি ফিচার', 'Core Shop Accounting Features')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(lang, 'কোনো অ্যাক্টিভেশন বা ইন্টারনেট ছাড়াই সচল', 'Active offline without activation')}
              </p>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-full">
              {pick(lang, 'চালু আছে (ফ্রি)', 'Unlocked (Free)')}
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

        {/* Pro Features (Unlocked Free for Everyone) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {pick(lang, 'প্রো ফিচারসমূহ (সবার জন্য ফ্রি)', 'Pro Features (Free for Everyone)')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {pick(
                  lang,
                  'অ্যাডভান্সড অ্যানালিটিক্স ও এনক্রিপ্টেড ব্যাকআপসহ সব প্রো টুল আনলক করা আছে',
                  'All Pro tools including analytics and encrypted backups are unlocked'
                )}
              </p>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-full">
              {pick(lang, 'চালু আছে (ফ্রি)', 'Unlocked (Free)')}
            </span>
          </div>

          <ul className="mt-4 space-y-3">
            {ALL_PRO_FEATURES.map((fid) => {
              const meta = PRO_FEATURES_META[fid];
              return (
                <li key={fid} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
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
    </div>
  );
}
