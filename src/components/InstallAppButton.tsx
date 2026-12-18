import React, { useState } from 'react';
import { Download, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { pick } from '../i18n/translations';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { Modal } from './Modal';

interface InstallAppButtonProps {
  compact?: boolean;
}

/** Button to install the PWA directly or show free offline installation steps. */
export function InstallAppButton({ compact = false }: InstallAppButtonProps) {
  const { lang } = useApp();
  const { canPrompt, isInstalled, isIos, triggerInstall } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0">
        <Smartphone className="w-3.5 h-3.5" />
        {pick(lang, 'অ্যাপ মোড', 'App Mode')}
      </span>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      const outcome = await triggerInstall();
      if (outcome !== 'unavailable') return;
    }
    setGuideOpen(true);
  };

  const platforms = [
    {
      icon: Smartphone,
      title: pick(lang, 'অ্যান্ড্রয়েড ফোন (Chrome ব্রাউজার)', 'Android Phone (Chrome)'),
      steps: pick(
        lang,
        'উপরের "অ্যাপ ইনস্টল" বাটনে চাপুন অথবা Chrome-এর ডানদিকে ⋮ মেনু থেকে "Install app" / "Add to Home screen" চাপুন।',
        'Tap "Install App" above or open the Chrome ⋮ menu and tap "Install app" / "Add to Home screen".'
      ),
      highlight: !isIos,
    },
    {
      icon: Smartphone,
      title: pick(lang, 'আইফোন / আইপ্যাড (Safari ব্রাউজার)', 'iPhone / iPad (Safari)'),
      steps: pick(
        lang,
        'নিচের Share (↑) আইকনে ট্যাপ করে "Add to Home Screen" বাছাই করুন, তারপর "Add" দিন।',
        'Tap the Share (↑) icon in Safari, choose "Add to Home Screen", then tap "Add".'
      ),
      highlight: isIos,
    },
    {
      icon: Monitor,
      title: pick(lang, 'কম্পিউটার (Windows / Mac — Chrome বা Edge)', 'Computer (Windows / Mac — Chrome or Edge)'),
      steps: pick(
        lang,
        'ব্রাউজারের অ্যাড্রেস বারের ডানদিকের Install আইকন (⊕) বা মেনু থেকে "Install দোকান হিসাব" চাপুন।',
        'Click the Install icon (⊕) in the address bar or choose "Install Dokan Hisab" from the browser menu.'
      ),
      highlight: false,
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 sm:px-3 py-2 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
        title={pick(lang, 'মোবাইল বা কম্পিউটারে ফ্রি অ্যাপ ইনস্টল করুন', 'Install free offline app')}
      >
        <Download className="w-3.5 h-3.5" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {pick(lang, 'অ্যাপ ইনস্টল', 'Install App')}
        </span>
      </button>

      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title={pick(lang, 'ফ্রিতে অ্যাপ হিসেবে ইনস্টল করুন', 'Install Free as an App')}
        subtitle={pick(
          lang,
          'একবার ইনস্টল করলে ইন্টারনেট ছাড়াও (অফলাইনে) সম্পূর্ণ ফ্রিতে ব্যবহার করা যাবে।',
          'Once installed, all core features work completely free and offline.'
        )}
      >
        <div className="space-y-3.5">
          {platforms.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className={`p-3.5 rounded-lg border ${
                  item.highlight
                    ? 'border-blue-300 bg-blue-50/50'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{item.steps}</p>
              </div>
            );
          })}

          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              {pick(
                lang,
                '১০০% ফ্রি ও নিরাপদ: আপনার দোকানের সব হিসাব, কাস্টমার ও বাকি খাতার তথ্য শুধু আপনার নিজের মোবাইল বা কম্পিউটারেই সেভ থাকে—কোনো মাসিক চার্জ বা অনলাইন অ্যাকাউন্ট লাগে না।',
                '100% Free & Private: All your shop ledger, customer, and baki data stay strictly on your own device with zero monthly fees.'
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setGuideOpen(false)}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            {pick(lang, 'বুঝেছি', 'Got it')}
          </button>
        </div>
      </Modal>
    </>
  );
}
