export type AppLanguage = 'bn' | 'en';

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank';

export type ShopType =
  | 'grocery'
  | 'pharmacy'
  | 'hardware'
  | 'clothing'
  | 'electronics'
  | 'stationery'
  | 'other';

export type UserRole = 'owner' | 'manager' | 'cashier';

export type ExpenseCategory =
  | 'stock_purchase'
  | 'shop_rent'
  | 'electricity'
  | 'staff_salary'
  | 'transport'
  | 'tea_snacks'
  | 'maintenance'
  | 'other';

export interface StaffPermissions {
  canAddSale: boolean;
  canManageBaki: boolean;
  canAddExpense: boolean;
  canViewReports: boolean;
  canManageUsers: boolean;
}

export interface UserProfile {
  uid: string;
  shopId: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  isActive: boolean;
  permissions: StaffPermissions;
  createdAt: string;
}

export interface ShopProfile {
  id: string;
  name: string;
  type: ShopType;
  ownerName: string;
  phone: string;
  bkashNumber: string;
  nagadNumber: string;
  address: string;
  openingCash: number;
  currency: 'BDT';
  timezone: 'Asia/Dhaka';
  language: AppLanguage;
  defaultReminderTemplate: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  address: string;
  dueBalance: number;
  totalBaki: number;
  totalPaid: number;
  notes?: string;
  lastTransactionAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaleRecord {
  id: string;
  shopId: string;
  saleType: 'cash' | 'baki';
  customerId?: string;
  customerName: string;
  amount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  itemsSummary: string;
  date: string; // YYYY-MM-DD in Asia/Dhaka
  createdAt: string;
  createdBy: string;
}

export interface BakiTransaction {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  type: 'baki' | 'payment';
  amount: number;
  paymentMethod: PaymentMethod;
  note: string;
  dueDate?: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD in Asia/Dhaka
  createdAt: string;
  createdBy: string;
}

export interface ExpenseRecord {
  id: string;
  shopId: string;
  category: ExpenseCategory;
  amount: number;
  paymentMethod: PaymentMethod;
  note: string;
  date: string; // YYYY-MM-DD in Asia/Dhaka
  createdAt: string;
  createdBy: string;
}

export interface ReminderLog {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  phone: string;
  dueAmount: number;
  message: string;
  channel: 'whatsapp';
  sentAt: string;
}

export interface AuthSession {
  isAuthenticated: boolean;
  isShopConfigured: boolean;
  currentUser: UserProfile | null;
}

export interface DokanStoreState {
  auth: AuthSession;
  shop: ShopProfile;
  customers: Customer[];
  sales: SaleRecord[];
  bakiTransactions: BakiTransaction[];
  expenses: ExpenseRecord[];
  staff: UserProfile[];
  reminders: ReminderLog[];
}
