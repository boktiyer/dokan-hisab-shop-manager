import React, { useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Store,
} from 'lucide-react';
import type { ShopProfile } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { pick, translateErrorCode } from '../i18n/translations';
import { formatDisplayDate, getTodayISO, isValidBDPhone } from '../utils/dates';
import { parseTakaToPoisha } from '../utils/money';
import { Modal } from '../components/Modal';

export function ShopsPage() {
  const {
    db,
    lang,
    settings,
    shops,
    activeShop,
    unlockShopWithPin,
    registerNewShop,
    fmtMoney,
    refreshData,
    showToast,
  } = useApp();

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<ShopProfile | null>(null);
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingCashText, setOpeningCashText] = useState('');
  const [openingCashDate, setOpeningCashDate] = useState(getTodayISO());
  const [receiptFooter, setReceiptFooter] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Secure PIN-verified Shop Switch Modal
  const [switchTarget, setSwitchTarget] = useState<ShopProfile | null>(null);
  const [switchPin, setSwitchPin] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [switching, setSwitching] = useState(false);

  // One-time Recovery Code Modal after creating a new shop
  const [newShopRecovery, setNewShopRecovery] = useState<{ shopName: string; code: string } | null>(
    null
  );
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const openCreateModal = () => {
    setEditingShop(null);
    setName('');
    setOwnerName(activeShop?.ownerName ?? '');
    setPhone('');
    setAddress('');
    setOpeningCashText('');
    setOpeningCashDate(getTodayISO());
    setReceiptFooter('ধন্যবাদ, আবার আসবেন!');
    setPin('');
    setConfirmPin('');
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (s: ShopProfile) => {
    setEditingShop(s);
    setName(s.name);
    setOwnerName(s.ownerName);
    setPhone(s.phone);
    setAddress(s.address);
    setReceiptFooter(s.receiptFooter);
    setError('');
    setModalOpen(true);
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !ownerName.trim()) {
      setError(
        pick(lang, 'দোকানের নাম ও মালিকের নাম লেখা আবশ্যক।', 'Shop name and owner name are required.')
      );
      return;
    }
    if (phone.trim() && !isValidBDPhone(phone)) {
      setError(
        pick(lang, 'সঠিক বাংলাদেশি মোবাইল নম্বর দিন।', 'Enter a valid Bangladeshi phone number.')
      );
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (editingShop) {
        await db.updateShop(editingShop.id, {
          name: name.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          receiptFooter: receiptFooter.trim(),
        });
        await refreshData();
        showToast(pick(lang, 'দোকানের তথ্য হালনাগাদ হয়েছে।', 'Shop details updated.'));
        setModalOpen(false);
      } else {
        if (pin.trim().length < 4) {
          setError(translateErrorCode('INVALID_PIN_LENGTH', lang));
          setSaving(false);
          return;
        }
        if (pin.trim() !== confirmPin.trim()) {
          setError(pick(lang, 'পিন দুটি মেলেনি।', 'PIN fields do not match.'));
          setSaving(false);
          return;
        }

        let openingCashPoisha = 0;
        if (openingCashText.trim()) {
          const parsed = parseTakaToPoisha(openingCashText);
          if (!parsed.ok) {
            setError(
              pick(lang, 'প্রারম্ভিক নগদের সঠিক পরিমাণ লিখুন।', 'Enter a valid opening cash amount.')
            );
            setSaving(false);
            return;
          }
          openingCashPoisha = parsed.poisha;
        }

        const result = await registerNewShop({
          name: name.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          address: address.trim(),
          pin: pin.trim(),
          openingCashPoisha,
          openingCashDate,
          receiptFooter: receiptFooter.trim(),
        });
        setModalOpen(false);
        setNewShopRecovery({ shopName: result.shop.name, code: result.recoveryCode });
        showToast(
          pick(
            lang,
            'নতুন আলাদা ডেটাবেসসহ দোকান তৈরি ও চালু হয়েছে।',
            'New shop created with its own isolated local database.'
          )
        );
      }
    } catch (err) {
      setError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSaving(false);
    }
  };

  const handleVerifySwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchTarget) return;
    setSwitching(true);
    setSwitchError('');
    try {
      const res = await unlockShopWithPin(switchTarget.id, switchPin);
      if (!res.ok) {
        setSwitchError(translateErrorCode(res.error ?? 'INVALID_PIN', lang));
        setSwitchPin('');
      } else {
        showToast(
          pick(
            lang,
            `"${switchTarget.name}" নিরাপদে চালু করা হয়েছে।`,
            `Securely switched to "${switchTarget.name}".`
          )
        );
        setSwitchTarget(null);
        setSwitchPin('');
      }
    } catch (err) {
      setSwitchError(translateErrorCode(err instanceof Error ? err.message : 'UNKNOWN', lang));
    } finally {
      setSwitching(false);
    }
  };

  const toggleArchive = async (shop: ShopProfile) => {
    const activeCount = shops.filter((s) => !s.isArchived).length;
    if (!shop.isArchived && activeCount <= 1) {
      showToast(
        pick(
          lang,
          'কমপক্ষে একটি সক্রিয় দোকান থাকতে হবে।',
          'At least one active shop profile must remain.'
        ),
        'error'
      );
      return;
    }
    if (activeShop?.id === shop.id && !shop.isArchived) {
      showToast(
        pick(
          lang,
          'বর্তমানে চালু দোকান আর্কাইভ করতে আগে অন্য দোকানে সুইচ করুন।',
          'Switch to another shop before archiving the currently open shop.'
        ),
        'error'
      );
      return;
    }
    await db.updateShop(shop.id, { isArchived: !shop.isArchived });
    await refreshData();
    showToast(
      shop.isArchived
        ? pick(lang, 'দোকানটি পুনরায় সক্রিয় করা হয়েছে।', 'Shop profile restored.')
        : pick(lang, 'দোকানটি আর্কাইভ করা হয়েছে (কোনো তথ্য মোছা হয়নি)।', 'Shop archived (no data deleted).'),
      'info'
    );
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {pick(lang, 'বিচ্ছিন্ন লোকাল দোকান প্রোফাইলসমূহ', 'Isolated Local Shop Profiles')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {pick(
              lang,
              'প্রতিটি দোকানের নিজস্ব আলাদা লোকাল ডেটাবেস ও নিজস্ব পিন আছে। অন্য দোকানে যেতে পিন যাচাই বাধ্যতামূলক।',
              'Every shop owns a separate isolated local database and PIN. Switching shops requires PIN verification.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {pick(lang, 'নতুন দোকান যোগ করুন', 'Create New Shop')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {shops.map((shop) => {
          const isActive = activeShop?.id === shop.id;
          return (
            <div
              key={shop.id}
              className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                isActive ? 'border-blue-600 ring-1 ring-blue-600/20' : 'border-slate-200'
              } ${shop.isArchived ? 'opacity-65' : ''}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Store className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 truncate">{shop.name}</h3>
                      <p className="text-xs text-slate-500 truncate">{shop.ownerName}</p>
                    </div>
                  </div>
                  {isActive && (
                    <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {pick(lang, 'বর্তমানে চালু', 'Unlocked')}
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-1 text-xs text-slate-600">
                  <div>
                    {pick(lang, 'মোবাইল:', 'Phone:')}{' '}
                    <span className="num-mono text-slate-800">{shop.phone || '—'}</span>
                  </div>
                  <div>
                    {pick(lang, 'ঠিকানা:', 'Address:')} {shop.address || '—'}
                  </div>
                  <div>
                    {pick(lang, 'প্রারম্ভিক নগদ:', 'Opening Cash:')}{' '}
                    <strong className="num text-slate-900">
                      {fmtMoney(shop.openingCashPoisha)}
                    </strong>{' '}
                    ({formatDisplayDate(shop.openingCashDate, lang, settings.useBanglaDigits)})
                  </div>
                  <div className="pt-1 text-[11px] text-slate-400 num-mono truncate">
                    DB: {shop.dbNamespace}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                {!shop.isArchived && !isActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSwitchTarget(shop);
                      setSwitchPin('');
                      setSwitchError('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {pick(lang, 'পিন দিয়ে চালু করুন', 'Unlock & Switch')}
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">
                    {shop.isArchived
                      ? pick(lang, 'আর্কাইভ করা আছে', 'Archived')
                      : pick(lang, 'বর্তমান সেশন', 'Current Session')}
                  </span>
                )}

                <div className="inline-flex items-center gap-1.5">
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => openEditModal(shop)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {pick(lang, 'সম্পাদনা', 'Edit')}
                    </button>
                  )}
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => toggleArchive(shop)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      {shop.isArchived ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          {pick(lang, 'সক্রিয় করুন', 'Restore')}
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5" />
                          {pick(lang, 'আর্কাইভ', 'Archive')}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Secure PIN Switch Modal */}
      <Modal
        open={Boolean(switchTarget)}
        onClose={() => setSwitchTarget(null)}
        title={pick(lang, 'দোকান পরিবর্তন — পিন যাচাই', 'Switch Shop — Verify PIN')}
        subtitle={
          switchTarget
            ? pick(
                lang,
                `"${switchTarget.name}"-এর আলাদা ডেটাবেস খুলতে এর পিন লিখুন।`,
                `Enter PIN for "${switchTarget.name}" to unlock its isolated database.`
              )
            : undefined
        }
      >
        <form onSubmit={handleVerifySwitch} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {pick(lang, 'পিন / পাসওয়ার্ড *', 'PIN / Password *')}
            </label>
            <input
              type="password"
              value={switchPin}
              onChange={(e) => setSwitchPin(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base num-mono focus:border-blue-600 focus:outline-none"
              autoFocus
            />
            {switchError && <p className="text-sm text-red-600 mt-1.5">{switchError}</p>}
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setSwitchTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              {pick(lang, 'বাতিল', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={switching}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              {switching
                ? pick(lang, 'যাচাই হচ্ছে...', 'Unlocking...')
                : pick(lang, 'আনলক করুন', 'Unlock Shop')}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-time Offline Recovery Code Modal after creating a new shop */}
      <Modal
        open={Boolean(newShopRecovery)}
        onClose={() => setNewShopRecovery(null)}
        title={pick(lang, 'নতুন দোকানের অফলাইন রিকভারি কোড', 'Offline Recovery Code for New Shop')}
      >
        {newShopRecovery && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              {pick(
                lang,
                `"${newShopRecovery.shopName}" তৈরি হয়েছে। পিন ভুলে গেলে অফলাইনে রিসেট করার জন্য নিচের কোডটি নিরাপদে লিখে রাখুন:`,
                `"${newShopRecovery.shopName}" is ready. Save this one-time recovery code safely in case you forget the PIN:`
              )}
            </p>
            <div className="bg-slate-50 border border-slate-300 rounded-xl p-4 text-center">
              <div className="text-xl font-bold tracking-wider num-mono text-slate-900 select-all">
                {newShopRecovery.code}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(newShopRecovery.code);
                  setCopiedRecovery(true);
                  window.setTimeout(() => setCopiedRecovery(false), 2000);
                }}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                {copiedRecovery ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedRecovery ? pick(lang, 'কপি হয়েছে', 'Copied') : pick(lang, 'কোড কপি করুন', 'Copy Code')}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setNewShopRecovery(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <KeyRound className="w-4 h-4" />
                {pick(lang, 'সংরক্ষণ করেছি, বন্ধ করুন', 'Saved, Close')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Shop Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingShop
            ? pick(lang, 'দোকানের তথ্য পরিবর্তন', 'Edit Shop Profile')
            : pick(lang, 'নতুন বিচ্ছিন্ন দোকান তৈরি', 'Create New Isolated Shop')
        }
      >
        <form onSubmit={handleSaveShop} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'দোকানের নাম *', 'Shop Name *')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={pick(lang, 'যেমন: মেসার্স রহমান স্টোর', 'e.g., M/S Rahman Store')}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'মালিকের নাম *', 'Owner Name *')}
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'দোকানের মোবাইল', 'Shop Phone')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {pick(lang, 'ঠিকানা', 'Address')}
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {!editingShop && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'নতুন দোকানের পিন / পাসওয়ার্ড *', 'Shop PIN / Password *')}
                  </label>
                  <input
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="••••"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'পিন নিশ্চিত করুন *', 'Confirm PIN *')}
                  </label>
                  <input
                    type="password"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="••••"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm num-mono focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'প্রারম্ভিক নগদ ব্যালেন্স (৳)', 'Opening Cash Balance (BDT)')}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={openingCashText}
                    onChange={(e) => setOpeningCashText(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm num focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {pick(lang, 'প্রারম্ভিক তারিখ', 'Opening Date')}
                  </label>
                  <input
                    type="date"
                    value={openingCashDate}
                    onChange={(e) => setOpeningCashDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {pick(lang, 'রসিদের নিচের লেখা (ফুটার)', 'Receipt / Print Footer Note')}
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              {pick(lang, 'বাতিল', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              {saving
                ? pick(lang, 'সংরক্ষণ হচ্ছে...', 'Saving...')
                : editingShop
                ? pick(lang, 'হালনাগাদ করুন', 'Save Changes')
                : pick(lang, 'দোকান তৈরি করুন', 'Create Shop')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
