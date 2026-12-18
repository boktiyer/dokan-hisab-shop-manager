/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { AuthGatePage } from './pages/AuthGatePage';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { BakiPage } from './pages/BakiPage';
import { SalesPage } from './pages/SalesPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { WhatsAppPage } from './pages/WhatsAppPage';
import { ReportsPage } from './pages/ReportsPage';
import { PrintingPage } from './pages/PrintingPage';
import { BackupPage } from './pages/BackupPage';
import { ShopsPage } from './pages/ShopsPage';
import { LicensePage } from './pages/LicensePage';
import { SettingsPage } from './pages/SettingsPage';

function ActivePageRouter() {
  const { route } = useApp();

  switch (route) {
    case 'dashboard':
      return <DashboardPage />;
    case 'customers':
      return <CustomersPage />;
    case 'baki':
      return <BakiPage />;
    case 'sales':
      return <SalesPage />;
    case 'collections':
      return <CollectionsPage />;
    case 'expenses':
      return <ExpensesPage />;
    case 'calculator':
      return <CalculatorPage />;
    case 'whatsapp':
      return <WhatsAppPage />;
    case 'reports':
      return <ReportsPage />;
    case 'printing':
      return <PrintingPage />;
    case 'backup':
      return <BackupPage />;
    case 'shops':
      return <ShopsPage />;
    case 'license':
      return <LicensePage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

function AppShell() {
  const { loading, unlockedShopId, activeShop } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-sm text-slate-500">
        লোকাল ডেটাবেস লোড হচ্ছে...
      </div>
    );
  }

  // Enforce local PIN authentication before mounting any shop's financial interface
  if (!unlockedShopId || !activeShop) {
    return <AuthGatePage />;
  }

  return (
    <Layout>
      <ActivePageRouter />
    </Layout>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
