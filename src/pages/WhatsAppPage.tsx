import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Info, Search, Wifi, WifiOff } from 'lucide-react';
import type { AppLanguage, CustomerWithBalance, WhatsAppTemplateId } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { pick } from '../i18n/translations';
import { formatDisplayDate, formatDisplayTime, normalizeBDPhoneForWhatsApp } from '../utils/dates';
import { formatBDT } from '../utils/money';

function buildReminderMessage(params: {
  template: WhatsAppTemplateId;
  msgLang: AppLanguage;
  shopName: string;
  shopPhone: string;
  customer: CustomerWithBalance;
  useBanglaDigits: boolean;
  alwaysShowPoisha: boolean;
}): string {
  const { template, msgLang, shopName, shopPhone, customer, useBanglaDigits, alwaysShowPoisha } =
    params;
  const dueStr = formatBDT(customer.outstandingBakiPoisha, {
    language: msgLang,
    useBanglaDigits,
    alwaysShowPoisha,
  });
  const totalBilledStr = formatBDT(customer.totalBakiGivenPoisha, {
    language: msgLang,
    useBanglaDigits,
    alwaysShowPoisha,
  });
  const totalPaidStr = formatBDT(customer.totalCollectedPoisha, {
    language: msgLang,
    useBanglaDigits,
    alwaysShowPoisha,
  });
  const lastDateStr = formatDisplayDate(customer.lastActivityDate, msgLang, useBanglaDigits);
  const phoneLine = shopPhone
    ? msgLang === 'bn'
      ? `\nযোগাযোগ: ${shopPhone}`
      : `\nContact: ${shopPhone}`
    : '';

  if (msgLang === 'bn') {
    if (template === 'polite') {
      return `আসসালামু আলাইকুম ${customer.name} ভাই/আপা,\n${shopName} থেকে বলছি। আপনার বর্তমান বকেয়া ${dueStr}। সুবিধামতো পরিশোধ করার জন্য বিনীত অনুরোধ রইল। ধন্যবাদ।${phoneLine}`;
    }
    if (template === 'firm') {
      return `আসসালামু আলাইকুম ${customer.name},\n${shopName}-এ আপনার মোট বকেয়া ${dueStr} পরিশোধের জন্য বাকি আছে। অনুগ্রহ করে দ্রুত হিসাবটি পরিশোধ করে সহযোগিতা করুন। ধন্যবাদ।${phoneLine}`;
    }
    return `আসসালামু আলাইকুম ${customer.name},\n${shopName} - বাকি হিসাবের সারসংক্ষেপ:\n• মোট বাকি হিসাব: ${totalBilledStr}\n• মোট পরিশোধিত: ${totalPaidStr}\n• বর্তমান বকেয়া: ${dueStr}\n• সর্বশেষ লেনদেন: ${lastDateStr}\n\nসুবিধামতো পরিশোধ করার জন্য অনুরোধ রইল। ধন্যবাদ।${phoneLine}`;
  }

  if (template === 'polite') {
    return `Assalamu Alaikum ${customer.name},\nThis is a polite reminder from ${shopName}. Your current outstanding baki balance is ${dueStr}. Kindly settle it at your convenience. Thank you.${phoneLine}`;
  }
  if (template === 'firm') {
    return `Hello ${customer.name},\nYour outstanding baki balance at ${shopName} is ${dueStr}. Please arrange payment as soon as possible. Thank you.${phoneLine}`;
  }
  return `Hello ${customer.name},\nBaki Statement Summary from ${shopName}:\n- Total Baki Billed: ${totalBilledStr}\n- Total Paid: ${totalPaidStr}\n- Current Outstanding Due: ${dueStr}\n- Last Activity: ${lastDateStr}\n\nPlease clear the balance at your convenience. Thank you.${phoneLine}`;
}

export function WhatsAppPage() {
  const {
    db,
    activeShop,
    lang,
    settings,
    customersWithBalances,
    whatsappLogs,
    fmtMoney,
    isOnline,
    refreshData,
    showToast,
    routeIntent,
    clearRouteIntent,
  } = useApp();

  const bakiCustomers = useMemo(
    () =>
      customersWithBalances
        .filter((c) => c.outstandingBakiPoisha > 0)
        .sort((a, b) => b.outstandingBakiPoisha - a.outstandingBakiPoisha),
    [customersWithBalances]
  );

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [template, setTemplate] = useState<WhatsAppTemplateId>(settings.defaultWhatsappTemplate);
  const [msgLang, setMsgLang] = useState<AppLanguage>(lang);
  const [messageText, setMessageText] = useState('');
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  useEffect(() => {
    if (routeIntent?.customerId) {
      setSelectedId(routeIntent.customerId);
      clearRouteIntent();
    } else if (!selectedId && bakiCustomers.length > 0) {
      setSelectedId(bakiCustomers[0].id);
    }
  }, [routeIntent, clearRouteIntent, bakiCustomers, selectedId]);

  const selectedCustomer = useMemo(
    () => bakiCustomers.find((c) => c.id === selectedId) ?? bakiCustomers[0] ?? null,
    [bakiCustomers, selectedId]
  );

  useEffect(() => {
    if (!selectedCustomer || !activeShop) {
      setMessageText('');
      return;
    }
    setMessageText(
      buildReminderMessage({
        template,
        msgLang,
        shopName: activeShop.name,
        shopPhone: activeShop.phone,
        customer: selectedCustomer,
        useBanglaDigits: settings.useBanglaDigits,
        alwaysShowPoisha: settings.alwaysShowPoisha,
      })
    );
  }, [selectedCustomer, activeShop, template, msgLang, settings.useBanglaDigits, settings.alwaysShowPoisha]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bakiCustomers;
    return bakiCustomers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [bakiCustomers, search]);

  const normalizedPhone = selectedCustomer
    ? normalizeBDPhoneForWhatsApp(selectedCustomer.phone)
    : null;

  const waUrl =
    normalizedPhone && messageText.trim()
      ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageText.trim())}`
      : null;

  const handleCopyOffline = async () => {
    if (!selectedCustomer || !activeShop || !messageText.trim()) return;
    try {
      await navigator.clipboard.writeText(messageText.trim());
    } catch {
      // Fallback textarea copy for restricted contexts
      const ta = document.createElement('textarea');
      ta.value = messageText.trim();
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    await db.addWhatsAppLog({
      shopId: activeShop.id,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      phone: selectedCustomer.phone,
      duePoishaAtTime: selectedCustomer.outstandingBakiPoisha,
      templateId: template,
      messageText: messageText.trim(),
      action: 'copied',
    });
    await refreshData();
    setCopiedJustNow(true);
    window.setTimeout(() => setCopiedJustNow(false), 2000);
    showToast(
      pick(
        lang,
        'রিমাইন্ডার মেসেজ অফলাইনে কপি করা হয়েছে (এখনো পাঠানো হয়নি)।',
        'Reminder text copied offline (not sent automatically).'
      ),
      'info'
    );
  };

  const handleLogWhatsAppOpen = async () => {
    if (!selectedCustomer || !activeShop || !messageText.trim()) return;
    await db.addWhatsAppLog({
      shopId: activeShop.id,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      phone: selectedCustomer.phone,
      duePoishaAtTime: selectedCustomer.outstandingBakiPoisha,
      templateId: template,
      messageText: messageText.trim(),
      action: 'opened_whatsapp',
    });
    await refreshData();
    showToast(
      pick(
        lang,
        'হোয়াটসঅ্যাপ খোলা হয়েছে। অনুগ্রহ করে হোয়াটসঅ্যাপের ভেতর থেকে নিজে সেন্ড বাটন চাপুন।',
        'WhatsApp opened. Please press Send manually inside WhatsApp.'
      ),
      'info'
    );
  };

  return (
    <div className="space-y-6">
      {/* Honest Offline / WhatsApp Notice */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-sm text-slate-700">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>
            {pick(
              lang,
              'দোকান হিসাব সম্পূর্ণ অফলাইনে রিমাইন্ডার মেসেজ তৈরি করে। এটি কখনোই স্বয়ংক্রিয়ভাবে মেসেজ পাঠায় না বা ডেলিভারি নিশ্চিত করে না। ইন্টারনেট থাকলে আপনি হোয়াটসঅ্যাপ খুলে নিজে পাঠাতে পারবেন।',
              'Dokan Hisab prepares reminder messages completely offline. It never sends messages automatically or claims delivery. When internet is available, you can open WhatsApp and send manually.'
            )}
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 text-slate-600">
          {isOnline ? (
            <>
              <Wifi className="w-4 h-4 text-emerald-700" />
              <span className="text-emerald-700">
                {pick(lang, 'ইন্টারনেট সংযুক্ত', 'Internet Available')}
              </span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-slate-500" />
              <span>{pick(lang, 'অফলাইন মোড', 'Offline Mode')}</span>
            </>
          )}
        </div>
      </div>

      {/* Main Split: Baki Customer Selector + Offline Message Composer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Customer Selector */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900 mb-2.5">
              {pick(lang, 'বকেয়া কাস্টমার নির্বাচন করুন', 'Select Customer with Baki')}
            </h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={pick(lang, 'নাম বা ফোন খুঁজুন...', 'Search name or phone...')}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {filteredList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {pick(lang, 'কোনো বকেয়া কাস্টমার নেই।', 'No customers with outstanding baki.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {filteredList.map((c) => {
                const active = selectedCustomer?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                      active ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-semibold truncate ${
                          active ? 'text-blue-700' : 'text-slate-900'
                        }`}
                      >
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-500 num-mono">
                        {c.phone || pick(lang, 'মোবাইল নম্বর নেই', 'No mobile number')}
                      </div>
                    </div>
                    <div className="text-sm font-bold text-red-600 num shrink-0">
                      {fmtMoney(c.outstandingBakiPoisha)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Message Composer */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {!selectedCustomer ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {pick(
                lang,
                'রিমাইন্ডার মেসেজ তৈরি করতে বাম পাশ থেকে একজন বকেয়া কাস্টমার বাছাই করুন।',
                'Select a customer with baki due from the left to prepare a reminder.'
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {selectedCustomer.name}
                  </h2>
                  <div className="text-xs text-slate-500">
                    {selectedCustomer.phone || pick(lang, 'ফোন নম্বর যোগ করা হয়নি', 'No phone saved')}{' '}
                    · {pick(lang, 'বর্তমান বকেয়া:', 'Current Due:')}{' '}
                    <strong className="text-red-600 num">
                      {fmtMoney(selectedCustomer.outstandingBakiPoisha)}
                    </strong>
                  </div>
                </div>

                {/* Language of Message */}
                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMsgLang('bn')}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      msgLang === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    বাংলা মেসেজ
                  </button>
                  <button
                    type="button"
                    onClick={() => setMsgLang('en')}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${
                      msgLang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              {/* Template Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {pick(lang, 'মেসেজের ধরন বাছাই করুন', 'Choose Reminder Template')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['polite', pick(lang, 'বিনীত অনুরোধ', 'Polite Reminder')],
                      ['firm', pick(lang, 'দ্রুত পরিশোধ', 'Firm Reminder')],
                      ['detailed', pick(lang, 'বিস্তারিত হিসাব', 'Mini Statement')],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTemplate(id)}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        template === id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Editable Message Preview */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {pick(lang, 'রিমাইন্ডার মেসেজ (প্রয়োজনে সম্পাদনা করুন)', 'Reminder Message (Editable)')}
                </label>
                <textarea
                  rows={6}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleCopyOffline}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  {copiedJustNow ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedJustNow
                    ? pick(lang, 'কপি হয়েছে', 'Copied')
                    : pick(lang, 'মেসেজ কপি করুন (অফলাইন)', 'Copy Message (Offline)')}
                </button>

                {waUrl && isOnline ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleLogWhatsAppOpen}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    {pick(lang, 'হোয়াটসঅ্যাপে খুলুন', 'Open in WhatsApp')}
                  </a>
                ) : (
                  <span className="text-xs text-slate-500">
                    {!normalizedPhone
                      ? pick(
                          lang,
                          'হোয়াটসঅ্যাপ খুলতে কাস্টমারের সঠিক ১১ সংখ্যার মোবাইল নম্বর যোগ করুন।',
                          'Add a valid 11-digit BD mobile number to open WhatsApp.'
                        )
                      : pick(
                          lang,
                          'বর্তমানে অফলাইন — মেসেজটি কপি করে রাখুন, ইন্টারনেট এলে হোয়াটসঅ্যাপে পাঠাতে পারবেন।',
                          'Currently offline — copy message now and send via WhatsApp once connected.'
                        )}
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Preparation History Log (Never claims Sent/Delivered) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'প্রস্তুতকৃত রিমাইন্ডার লগ', 'Prepared Reminder Log')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {pick(
              lang,
              'এখানে শুধু মেসেজ কপি করা বা হোয়াটসঅ্যাপ খোলার রেকর্ড থাকে—ডেলিভারি স্ট্যাটাস নয়।',
              'Records only local message copy or WhatsApp launch events—never claims delivery.'
            )}
          </p>
        </div>

        {whatsappLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {pick(lang, 'এখনো কোনো রিমাইন্ডার প্রস্তুত করা হয়নি।', 'No reminders prepared yet.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{pick(lang, 'সময়', 'Date & Time')}</th>
                  <th className="py-3 px-4">{pick(lang, 'কাস্টমার', 'Customer')}</th>
                  <th className="py-3 px-4 text-right">{pick(lang, 'তৎকালীন বকেয়া', 'Due at Time')}</th>
                  <th className="py-3 px-4">{pick(lang, 'অবস্থা (লোকাল)', 'Local Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {whatsappLogs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(log.createdAt, lang, settings.useBanglaDigits)} ·{' '}
                      {formatDisplayTime(log.createdAt, lang, settings.useBanglaDigits)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{log.customerName}</div>
                      <div className="text-xs text-slate-500 num-mono">{log.phone || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-red-600 num whitespace-nowrap">
                      {fmtMoney(log.duePoishaAtTime)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {log.action === 'copied'
                        ? pick(lang, 'অফলাইনে কপি করা হয়েছে (পাঠানো হয়নি)', 'Copied Offline (Not Sent)')
                        : pick(
                            lang,
                            'হোয়াটসঅ্যাপ খোলা হয়েছে (ডেলিভারি নিশ্চিত নয়)',
                            'Opened in WhatsApp (Delivery Unverified)'
                          )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
