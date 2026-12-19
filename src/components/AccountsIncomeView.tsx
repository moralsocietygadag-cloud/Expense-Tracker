import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  ACCOUNT_TYPE_MAP,
  getIncomeCategoryMeta,
  INCOME_CATEGORIES,
} from '../constants/finance';
import {
  AccountType,
  AccountWithBalance,
  CashFlowSummary,
  FinancialAccount,
  Income,
} from '../types/expense';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
} from '../utils/formatters';

interface AccountsIncomeViewProps {
  monthKey: string;
  accounts: AccountWithBalance[];
  incomes: Income[];
  cashFlow: CashFlowSummary;
  onAddAccount: () => void;
  onEditAccount: (account: FinancialAccount) => void;
  onDeleteAccount: (account: FinancialAccount) => void;
  onAddIncome: () => void;
  onEditIncome: (income: Income) => void;
  onDeleteIncome: (income: Income) => void;
}

function AccountTypeIcon({ type }: { type: AccountType }) {
  switch (type) {
    case 'credit_card':
      return <CreditCard className="h-4 w-4 text-amber-700" aria-hidden="true" />;
    case 'cash':
      return <Banknote className="h-4 w-4 text-emerald-700" aria-hidden="true" />;
    case 'wallet':
      return <Smartphone className="h-4 w-4 text-violet-700" aria-hidden="true" />;
    default:
      return <Landmark className="h-4 w-4 text-sky-700" aria-hidden="true" />;
  }
}

function getNextMonthlyDayLabel(day: number | null): string | null {
  if (!day || day < 1 || day > 31) return null;
  const now = new Date();
  const today = now.getDate();
  const daysInCurrentMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0
  ).getDate();
  const clampedTodayDue = Math.min(day, daysInCurrentMonth);
  let diff = clampedTodayDue - today;
  if (diff < 0) {
    const nextMonthDays = new Date(
      now.getFullYear(),
      now.getMonth() + 2,
      0
    ).getDate();
    diff = daysInCurrentMonth - today + Math.min(day, nextMonthDays);
  }
  if (diff === 0) return `Due today (${day})`;
  if (diff === 1) return `Tomorrow (${day})`;
  return `Day ${day} each month`;
}

export function AccountsIncomeView({
  monthKey,
  accounts,
  incomes,
  cashFlow,
  onAddAccount,
  onEditAccount,
  onDeleteAccount,
  onAddIncome,
  onEditIncome,
  onDeleteIncome,
}: AccountsIncomeViewProps) {
  const [incomeScope, setIncomeScope] = useState<'month' | 'all'>('month');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const monthLabel = formatMonthLabel(monthKey);
  const accountNameMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts]
  );

  const liquidAccounts = useMemo(
    () => accounts.filter((a) => a.accountType !== 'credit_card'),
    [accounts]
  );
  const creditCards = useMemo(
    () => accounts.filter((a) => a.accountType === 'credit_card'),
    [accounts]
  );

  const totalLiquidBalance = useMemo(
    () => liquidAccounts.reduce((s, a) => s + a.currentBalance, 0),
    [liquidAccounts]
  );
  const totalCardUsed = useMemo(
    () => Math.round(creditCards.reduce((s, c) => s + c.creditUsed, 0) * 100) / 100,
    [creditCards]
  );
  const cardsWithLimit = useMemo(
    () => creditCards.filter((c) => c.creditLimit !== null && c.creditLimit > 0),
    [creditCards]
  );
  const totalCardLimit = useMemo(
    () =>
      Math.round(
        cardsWithLimit.reduce((s, c) => s + (c.creditLimit ?? 0), 0) * 100
      ) / 100,
    [cardsWithLimit]
  );
  const limitedCardsUsed = useMemo(
    () =>
      Math.round(
        cardsWithLimit.reduce((s, c) => s + c.creditUsed, 0) * 100
      ) / 100,
    [cardsWithLimit]
  );
  const overallCardUtil =
    totalCardLimit > 0
      ? Math.round((limitedCardsUsed / totalCardLimit) * 100)
      : null;

  const filteredIncomes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incomes
      .filter((inc) => {
        if (incomeScope === 'month' && !inc.date.startsWith(monthKey)) {
          return false;
        }
        if (categoryFilter !== 'all' && inc.category !== categoryFilter) {
          return false;
        }
        if (q && !inc.source.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [incomes, incomeScope, monthKey, categoryFilter, searchQuery]);

  const monthIncomeCount = useMemo(
    () => incomes.filter((i) => i.date.startsWith(monthKey)).length,
    [incomes, monthKey]
  );

  const cashFlowMax = Math.max(cashFlow.monthIncome, cashFlow.monthExpense, 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Accounts, Credit Cards &amp; Income
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Keep bank balances, UPI wallets, cash, credit card limits, and salary/freelance income in sync with your expenses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Add Account / Card</span>
          </button>
          <button
            type="button"
            onClick={onAddIncome}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Income</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Liquid Cash &amp; Bank
            </span>
            <Wallet className="h-4 w-4 text-teal-700" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(totalLiquidBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across {liquidAccounts.length}{' '}
            {liquidAccounts.length === 1 ? 'account' : 'accounts'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Credit Card Dues
            </span>
            <CreditCard className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(totalCardUsed)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {creditCards.length === 0
              ? 'No credit cards added yet'
              : overallCardUtil !== null
                ? `${overallCardUtil}% of ${formatINR(totalCardLimit)} total limit`
                : `${creditCards.length} ${creditCards.length === 1 ? 'card' : 'cards'} tracked`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Income ({monthLabel})
            </span>
            <ArrowDownLeft
              className="h-4 w-4 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatINR(cashFlow.monthIncome)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {monthIncomeCount}{' '}
            {monthIncomeCount === 1 ? 'income entry' : 'income entries'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Net Cash Flow ({monthLabel})
            </span>
            <TrendingUp className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              cashFlow.netSavings >= 0 ? 'text-slate-900' : 'text-red-600'
            }`}
          >
            {cashFlow.netSavings > 0 ? '+' : ''}
            {formatINR(cashFlow.netSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {cashFlow.savingsRatePct !== null
              ? `Savings rate: ${Math.round(cashFlow.savingsRatePct)}% of income`
              : `Spent ${formatINR(cashFlow.monthExpense)} this month`}
          </p>
        </div>
      </div>

      {/* Financial Accounts & Credit Card Tracker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Your Accounts &amp; Credit Cards
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Balances update automatically whenever you link an expense or income to an account.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Account</span>
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              No bank accounts, wallets, or credit cards added yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Add your primary bank account, cash wallet, or credit card to track real-time balances, card credit utilization, and statement due dates.
            </p>
            <button
              type="button"
              onClick={onAddAccount}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add First Account or Card</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {accounts.map((acc) => {
              const meta = ACCOUNT_TYPE_MAP.get(acc.accountType);
              const isCard = acc.accountType === 'credit_card';
              const utilPct =
                acc.utilizationPct !== null ? Math.round(acc.utilizationPct) : null;
              const utilColor =
                utilPct === null
                  ? 'bg-slate-400'
                  : utilPct >= 70
                    ? 'bg-red-500'
                    : utilPct >= 30
                      ? 'bg-amber-500'
                      : 'bg-emerald-600';
              const dueLabel = getNextMonthlyDayLabel(acc.dueDay);

              return (
                <div
                  key={acc.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                    isCard
                      ? 'border-amber-200/80 bg-amber-50/20'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white">
                          <AccountTypeIcon type={acc.accountType} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {acc.name}
                          </p>
                          <span
                            className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              meta?.badgeClass ?? 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {meta?.shortLabel ?? acc.accountType}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditAccount(acc)}
                          aria-label={`Edit ${acc.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAccount(acc)}
                          aria-label={`Delete ${acc.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4">
                      <p className="text-[11px] font-medium text-slate-500">
                        {isCard ? 'Current Outstanding' : 'Current Balance'}
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
                          isCard
                            ? acc.creditUsed > 0
                              ? 'text-amber-900'
                              : 'text-emerald-700'
                            : acc.currentBalance < 0
                              ? 'text-red-600'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatINR(isCard ? acc.creditUsed : acc.currentBalance)}
                      </p>
                    </div>

                    {isCard && acc.creditLimit !== null && acc.creditLimit > 0 && (
                      <div className="mt-3 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Limit: {formatINR(acc.creditLimit)}</span>
                          <span className="font-semibold tabular-nums">
                            {utilPct}% used
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${utilColor}`}
                            style={{ width: `${Math.min(100, utilPct ?? 0)}%` }}
                          />
                        </div>
                        {acc.availableCredit !== null && (
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Available credit: {formatINR(Math.max(0, acc.availableCredit))}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    {isCard ? (
                      <>
                        <span>
                          {acc.billingDay ? `Bill: Day ${acc.billingDay}` : 'No billing day'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                          <CalendarClock className="h-3 w-3" aria-hidden="true" />
                          {dueLabel ?? 'No due day'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="tabular-nums">
                          +{formatINR(acc.linkedIncomeTotal)} in
                        </span>
                        <span className="tabular-nums">
                          -{formatINR(acc.linkedExpenseTotal)} out
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Month Cash Flow Comparison + Income Ledger */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Income Management
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Compare incoming cash against monthly expenses for {monthLabel}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setIncomeScope('month')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  incomeScope === 'month'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {monthLabel}
              </button>
              <button
                type="button"
                onClick={() => setIncomeScope('all')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  incomeScope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Time
              </button>
            </div>
            <button
              type="button"
              onClick={onAddIncome}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Record Income</span>
            </button>
          </div>
        </div>

        {/* Visual Month Cash Flow Bar */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Monthly Income ({monthLabel})
              </span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                {formatINR(cashFlow.monthIncome)}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{
                  width: `${Math.min(100, Math.round((cashFlow.monthIncome / cashFlowMax) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                Monthly Expenses ({monthLabel})
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(cashFlow.monthExpense)}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-rose-500"
                style={{
                  width: `${Math.min(100, Math.round((cashFlow.monthExpense / cashFlowMax) * 100))}%`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Income Filter Row */}
        {incomes.length > 0 && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search income sources..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter income category"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">All Income Categories</option>
              {INCOME_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {filteredIncomes.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              {incomes.length === 0
                ? 'No income recorded yet'
                : 'No income entries match this filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Record salary, freelance payments, dividends, or refunds to track your monthly savings rate.
            </p>
            {incomes.length === 0 && (
              <button
                type="button"
                onClick={onAddIncome}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Your First Income</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-3">Source</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">Account</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="py-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredIncomes.map((inc) => {
                  const catMeta = getIncomeCategoryMeta(inc.category);
                  const accountName = inc.accountId
                    ? accountNameMap.get(inc.accountId)
                    : null;
                  return (
                    <tr key={inc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-medium text-slate-900">
                        {inc.source}
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: catMeta.color }}
                          />
                          {catMeta.name}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        {accountName ?? 'Unlinked'}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-600 tabular-nums">
                        {formatDisplayDate(inc.date)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        +{formatINR(inc.amount)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditIncome(inc)}
                            aria-label={`Edit ${inc.source}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIncome(inc)}
                            aria-label={`Delete ${inc.source}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
