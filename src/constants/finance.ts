import { AccountType, IncomeCategory } from '../types/expense';

export interface AccountTypeMeta {
  id: AccountType;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const ACCOUNT_TYPE_OPTIONS: AccountTypeMeta[] = [
  {
    id: 'bank',
    label: 'Bank Account',
    shortLabel: 'Bank',
    description: 'Savings or salary account for UPI, NEFT, or debit card spends',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'wallet',
    label: 'UPI / Digital Wallet',
    shortLabel: 'Wallet',
    description: 'Paytm, PhonePe wallet, Fastag, or Sodexo / meal card',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  {
    id: 'cash',
    label: 'Cash in Hand',
    shortLabel: 'Cash',
    description: 'Physical wallet cash for everyday small purchases',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'credit_card',
    label: 'Credit Card',
    shortLabel: 'Credit Card',
    description: 'Track card spends, credit limit, utilization, and due day',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
];

export const ACCOUNT_TYPE_MAP = new Map<AccountType, AccountTypeMeta>(
  ACCOUNT_TYPE_OPTIONS.map((opt) => [opt.id, opt])
);

export interface IncomeCategoryMeta {
  id: IncomeCategory;
  name: string;
  color: string;
}

export const INCOME_CATEGORIES: IncomeCategoryMeta[] = [
  { id: 'salary', name: 'Salary', color: '#0F766E' },
  { id: 'freelance', name: 'Freelance & Consulting', color: '#2563EB' },
  { id: 'business', name: 'Business Income', color: '#7C3AED' },
  { id: 'investment', name: 'Interest & Dividends', color: '#059669' },
  { id: 'rental', name: 'Rental Income', color: '#D97706' },
  { id: 'gift', name: 'Family / Gift', color: '#DB2777' },
  { id: 'refund', name: 'Refund / Cashback', color: '#0891B2' },
  { id: 'other', name: 'Other Income', color: '#475569' },
];

export const INCOME_CATEGORY_MAP = new Map<string, IncomeCategoryMeta>(
  INCOME_CATEGORIES.map((c) => [c.id, c])
);

export function getIncomeCategoryMeta(categoryId: string): IncomeCategoryMeta {
  const key = categoryId.trim().toLowerCase();
  return (
    INCOME_CATEGORY_MAP.get(key) ?? {
      id: 'other',
      name: categoryId || 'Other Income',
      color: '#475569',
    }
  );
}
