export interface Category {
  id: string;
  name: string;
  color: string;
  isDefault: boolean;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  categoryId: string;
  date: string; // YYYY-MM-DD
  accountId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MonthlyBudgetMap = Record<string, number>;

export type AppTab =
  | 'dashboard'
  | 'expenses'
  | 'accounts'
  | 'planning'
  | 'reports'
  | 'summary'
  | 'categories';

export type SortField = 'date' | 'amount' | 'name';

export type SortDirection = 'asc' | 'desc';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'danger';
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export type DateRangePreset = 'month' | '7d' | '30d' | 'year' | 'all' | 'custom';

export interface DateRangeFilter {
  preset: DateRangePreset;
  from: string;
  to: string;
}

export type CategoryBudgetMap = Record<string, Record<string, number>>;

export interface BudgetRecord {
  id: string;
  monthKey: string;
  categoryId: string;
  amount: number;
}

export interface SpendingAlert {
  id: string;
  scope: 'monthly' | 'category';
  title: string;
  message: string;
  severity: 'warning' | 'danger';
  percentUsed: number;
  spent: number;
  limit: number;
  categoryId?: string;
}

export type AccountType = 'bank' | 'cash' | 'wallet' | 'credit_card';

export interface FinancialAccount {
  id: string;
  name: string;
  accountType: AccountType;
  openingBalance: number;
  creditLimit: number | null;
  billingDay: number | null;
  dueDay: number | null;
  createdAt: string;
}

export interface AccountWithBalance extends FinancialAccount {
  linkedIncomeTotal: number;
  linkedExpenseTotal: number;
  currentBalance: number;
  creditUsed: number;
  availableCredit: number | null;
  utilizationPct: number | null;
}

export type IncomeCategory =
  | 'salary'
  | 'freelance'
  | 'business'
  | 'investment'
  | 'rental'
  | 'gift'
  | 'refund'
  | 'other';

export interface Income {
  id: string;
  source: string;
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
  accountId: string | null;
  createdAt: string;
}

export interface CashFlowSummary {
  monthIncome: number;
  monthExpense: number;
  netSavings: number;
  savingsRatePct: number | null;
  allTimeIncome: number;
  allTimeExpense: number;
}

export type RecurringKind = 'recurring_expense' | 'recurring_income' | 'bill';

export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly';

export interface RecurringItem {
  id: string;
  kind: RecurringKind;
  title: string;
  amount: number;
  category: string;
  frequency: RecurringFrequency;
  nextDueDate: string; // YYYY-MM-DD
  accountId: string | null;
  autoLog: boolean;
  isActive: boolean;
  lastProcessedDate: string | null;
  createdAt: string;
}

export interface FinancialGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  createdAt: string;
}

export interface LoanItem {
  id: string;
  title: string;
  lender: string;
  principal: number;
  interestRate: number;
  emiAmount: number;
  remainingBalance: number;
  tenureMonths: number;
  paidEmis: number;
  nextDueDate: string | null;
  accountId: string | null;
  createdAt: string;
}

export interface UpcomingDueReminder {
  id: string;
  sourceType: 'recurring' | 'loan';
  kindLabel: string;
  title: string;
  amount: number;
  dueDate: string;
  daysUntilDue: number;
  accountId: string | null;
  recurringItem?: RecurringItem;
  loanItem?: LoanItem;
}

export interface CategorySlice {
  category: Category;
  total: number;
  count: number;
  percentage: number;
}

