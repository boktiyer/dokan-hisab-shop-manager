import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calculator,
  DatabaseBackup,
  HandCoins,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquareText,
  Printer,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute } from '../types/accounting';
import { useApp } from '../context/AppContext';
import { NAV_LABELS, pick } from '../i18n/translations';
import { InstallAppButton } from './InstallAppButton';

interface NavGroup {
  labelBn: string;
  labelEn: string;
  items: Array<{ route: AppRoute; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelBn: 'দৈনিক হিসাব',
    labelEn: 'Daily Accounting',
    items: [
      { route: 'dashboard', icon: LayoutDashboard },
      { route: 'sales', icon: ShoppingBag },
      { route: 'collections', icon: HandCoins },
      { route: 'baki', icon: BookOpen },
      { route: 'customers', icon: Users },
      { route: 'expenses', icon: Receipt },
    ],
  },
  {
    labelBn: 'সহায়ক টুল ও রিপোর্ট',
    labelEn: 'Tools & Reports',
    items: [
      { route: 'whatsapp', icon: MessageSquareText },
      { route: 'calculator', icon: Calculator },
      { route: 'reports', icon: BarChart3 },
      { route: 'printing', icon: Printer },
    ],
  },
  {
    labelBn: 'ব্যবস্থাপনা ও লাইসেন্স',
    labelEn: 'Management & License',
    items: [
      { route: 'backup', icon: DatabaseBackup },
      { route: 'shops', icon: Store },
      { route: 'license', icon: ShieldCheck },
      { route: 'settings', icon: Settings },
    ],
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    lang,
    route,
    navigate,
    activeShop,
    licenseStatus,
    lockCurrentShop,
    updateSettings,
    toast,
    dismissToast,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (r: AppRoute) => {
    navigate(r);
    setMobileMenuOpen(false);
  };

  const toggleLanguage = async () => {
    const nextLang = lang === 'bn' ? 'en' : 'bn';
    await updateSettings({ language: nextLang });
  };

  const handleLockAndSwitch = async () => {
    setMobileMenuOpen(false);
    await lockCurrentShop();
  };

  const isPro = licenseStatus.plan === 'pro' && licenseStatus.isValid;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Title & Active Isolated Shop Header */}
      <div className="px-5 pt-4 pb-4 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <img
              src="/logo.png"
              alt={pick(lang, 'দোকান হিসাব', 'Dokan Hisab')}
              className="h-10 w-auto object-contain"
            />
            <div className="text-xs text-slate-500 truncate mt-1">
              {isPro
                ? pick(lang, 'প্রো সংস্করণ · অফলাইন', 'Pro Edition · Offline')
                : pick(lang, 'ফ্রি সংস্করণ · অফলাইন', 'Free Edition · Offline')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            aria-label="Close Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Isolated Shop Summary + Secure Lock/Switch */}
        {activeShop && (
          <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-sm font-semibold text-slate-900 truncate">{activeShop.name}</div>
            <div className="text-xs text-slate-500 truncate mt-0.5">
              {activeShop.ownerName}
              {activeShop.isDemo ? ` · ${pick(lang, 'ডেমো', 'Demo')}` : ''}
            </div>
            <button
              type="button"
              onClick={handleLockAndSwitch}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              {pick(lang, 'লক / দোকান পরিবর্তন', 'Lock / Switch Shop')}
            </button>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.labelEn}>
            <div className="px-3 mb-1.5 text-xs font-medium text-slate-400">
              {lang === 'bn' ? group.labelBn : group.labelEn}
            </div>
            <div className="space-y-0.5">
              {group.items.map(({ route: r, icon: Icon }) => {
                const active = route === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleNav(r)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${
                        active ? 'text-white' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{NAV_LABELS[r][lang]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Developer Credit */}
      <div className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
        <span>{pick(lang, 'ডেভেলপার:', 'Developer:')} </span>
        <a
          href="https://boktiyer-hossen-portfolio.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
        >
          Boktiyer Hossen
        </a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0 no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-900/40 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-[276px] max-w-[85vw] h-full bg-white shadow-xl">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col bg-slate-50/60">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
              {NAV_LABELS[route][lang]}
            </h1>
            {activeShop && (
              <span className="hidden md:inline text-sm text-slate-400 truncate">
                · {activeShop.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <InstallAppButton compact />

            <button
              type="button"
              onClick={toggleLanguage}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              title={pick(lang, 'ভাষা পরিবর্তন করুন', 'Switch language')}
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>

            {route !== 'sales' && (
              <button
                type="button"
                onClick={() => navigate('sales')}
                className="px-3 sm:px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {pick(lang, '+ নতুন বিক্রি', '+ New Sale')}
              </button>
            )}
          </div>
        </header>

        {/* Main Page Body */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto">
          {children}
        </main>

        <footer className="border-t border-slate-200/80 px-4 sm:px-6 lg:px-8 py-4 pb-24 lg:pb-4 text-center text-xs text-slate-500 no-print">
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

      {/* Mobile Bottom Navigation Bar (App Mode) */}
      <nav
        aria-label={pick(lang, 'মোবাইল নেভিগেশন', 'Mobile Navigation')}
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-1 py-1.5 grid grid-cols-5 gap-1 no-print"
      >
        {(
          [
            { r: 'dashboard', icon: LayoutDashboard, bn: 'হোম', en: 'Home' },
            { r: 'sales', icon: ShoppingBag, bn: 'বিক্রি', en: 'Sales' },
            { r: 'collections', icon: HandCoins, bn: 'আদায়', en: 'Collect' },
            { r: 'baki', icon: BookOpen, bn: 'বাকি', en: 'Baki' },
          ] as const
        ).map(({ r, icon: Icon, bn, en }) => {
          const active = route === r;
          return (
            <button
              key={r}
              type="button"
              onClick={() => handleNav(r)}
              className={`flex flex-col items-center justify-center py-1 rounded-lg text-[11px] font-medium transition-colors ${
                active ? 'text-blue-600 bg-blue-50/70' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="truncate max-w-full px-1">{pick(lang, bn, en)}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[11px] font-medium transition-colors ${
            mobileMenuOpen ? 'text-blue-600 bg-blue-50/70' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Menu className="w-5 h-5 mb-0.5" />
          <span className="truncate max-w-full px-1">{pick(lang, 'মেনু', 'Menu')}</span>
        </button>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md no-print">
          <div
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border shadow-lg text-sm font-medium ${
              toast.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : toast.kind === 'info'
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={dismissToast}
              className="p-1 opacity-70 hover:opacity-100 rounded"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
