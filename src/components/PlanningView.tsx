import { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Landmark,
  Loader2,
  Pencil,
  PiggyBank,
  Play,
  Plus,
  Repeat,
  Target,
  Trash2,
} from 'lucide-react';
import { resolveCategoryId } from '../constants/categories';
import { getIncomeCategoryMeta } from '../constants/finance';
import {
  Category,
  FinancialAccount,
  FinancialGoal,
  LoanItem,
  RecurringItem,
  RecurringKind,
} from '../types/expense';
import {
  diffCalendarDaysISO,
  estimateMonthlyCommitmentTotal,
  summarizeGoals,
} from '../utils/analytics';
import { formatDisplayDate, formatINR, getTodayISO } from '../utils/formatters';

interface PlanningViewProps {
  recurringItems: RecurringItem[];
  goals: FinancialGoal[];
  loans: LoanItem[];
  categories: Category[];
  accounts: FinancialAccount[];
  onAddRecurring: () => void;
  onEditRecurring: (item: RecurringItem) => void;
  onProcessRecurring: (item: RecurringItem) => Promise<void>;
  onDeleteRecurring: (item: RecurringItem) => void;
  onAddGoal: () => void;
  onEditGoal: (goal: FinancialGoal) => void;
  onContributeGoal: (goal: FinancialGoal) => void;
  onDeleteGoal: (goal: FinancialGoal) => void;
  onAddLoan: () => void;
  onEditLoan: (loan: LoanItem) => void;
  onPayLoanEmi: (loan: LoanItem) => Promise<void>;
  onDeleteLoan: (loan: LoanItem) => void;
}

const KIND_LABELS: Record<RecurringKind, { label: string; badgeClass: string }> = {
  bill: {
    label: 'Bill Reminder',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  recurring_expense: {
    label: 'Recurring Expense',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  recurring_income: {
    label: 'Recurring Income',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
};

function getDueBadge(nextDueDate: string, isActive: boolean): {
  label: string;
  badgeClass: string;
} {
  if (!isActive) {
    return {
      label: 'Paused',
      badgeClass: 'border-slate-200 bg-slate-100 text-slate-600',
    };
  }
  const days = diffCalendarDaysISO(getTodayISO(), nextDueDate);
  if (days < 0) {
    return {
      label: `Overdue (${Math.abs(days)}d)`,
      badgeClass: 'border-red-200 bg-red-50 text-red-700',
    };
  }
  if (days === 0) {
    return {
      label: 'Due Today',
      badgeClass: 'border-amber-300 bg-amber-100 text-amber-950',
    };
  }
  if (days <= 7) {
    return {
      label: `Due in ${days}d`,
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  return {
    label: formatDisplayDate(nextDueDate),
    badgeClass: 'border-slate-200 bg-slate-50 text-slate-600',
  };
}

export function PlanningView({
  recurringItems,
  goals,
  loans,
  categories,
  accounts,
  onAddRecurring,
  onEditRecurring,
  onProcessRecurring,
  onDeleteRecurring,
  onAddGoal,
  onEditGoal,
  onContributeGoal,
  onDeleteGoal,
  onAddLoan,
  onEditLoan,
  onPayLoanEmi,
  onDeleteLoan,
}: PlanningViewProps) {
  const [kindFilter, setKindFilter] = useState<'all' | RecurringKind>('all');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [busyLoanId, setBusyLoanId] = useState<string | null>(null);

  const todayISO = getTodayISO();
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts]
  );

  const monthlyCommitments = useMemo(
    () => estimateMonthlyCommitmentTotal(recurringItems, loans),
    [recurringItems, loans]
  );
  const goalsSummary = useMemo(() => summarizeGoals(goals), [goals]);
  const totalLoanDebt = useMemo(
    () => loans.reduce((s, l) => s + l.remainingBalance, 0),
    [loans]
  );

  const dueSoonStats = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const item of recurringItems) {
      if (!item.isActive || item.kind === 'recurring_income') continue;
      if (diffCalendarDaysISO(todayISO, item.nextDueDate) <= 7) {
        count += 1;
        total += item.amount;
      }
    }
    for (const loan of loans) {
      if (loan.remainingBalance <= 0 || !loan.nextDueDate) continue;
      if (diffCalendarDaysISO(todayISO, loan.nextDueDate) <= 7) {
        count += 1;
        total += loan.emiAmount;
      }
    }
    return { count, total };
  }, [recurringItems, loans, todayISO]);

  const filteredRecurring = useMemo(() => {
    return recurringItems.filter((item) =>
      kindFilter === 'all' ? true : item.kind === kindFilter
    );
  }, [recurringItems, kindFilter]);

  async function handleRunRecurring(item: RecurringItem) {
    if (busyItemId || !item.isActive) return;
    setBusyItemId(item.id);
    try {
      await onProcessRecurring(item);
    } catch {
      // Parent handler already surfaces error toast/session expiry
    } finally {
      setBusyItemId(null);
    }
  }

  async function handlePayEmi(loan: LoanItem) {
    if (busyLoanId) return;
    setBusyLoanId(loan.id);
    try {
      await onPayLoanEmi(loan);
    } catch {
      // Parent handler already surfaces error toast/session expiry
    } finally {
      setBusyLoanId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Planning, Bills, Goals &amp; Loans
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Track upcoming bills and subscriptions, save toward targets, and manage loans &amp; EMIs in one place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddRecurring}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Add Bill / Recurring</span>
          </button>
          <button
            type="button"
            onClick={onAddGoal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>Add Goal</span>
          </button>
          <button
            type="button"
            onClick={onAddLoan}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Loan / EMI</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Due Within 7 Days
            </span>
            <BellRing className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(dueSoonStats.total)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {dueSoonStats.count}{' '}
            {dueSoonStats.count === 1 ? 'bill or EMI due soon' : 'bills & EMIs due soon'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Monthly Commitments
            </span>
            <Repeat className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(monthlyCommitments)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Estimated recurring bills + loan EMIs
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Goals Saved
            </span>
            <Target className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatINR(goalsSummary.totalSaved)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {goals.length === 0
              ? 'No goals created yet'
              : `${goalsSummary.overallPct}% of ${formatINR(goalsSummary.totalTarget)} target`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Remaining Loan Debt
            </span>
            <Landmark className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(totalLoanDebt)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across {loans.length} {loans.length === 1 ? 'loan' : 'loans'}
          </p>
        </div>
      </div>

      {/* Section 1: Recurring Transactions & Bill Reminders */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Recurring Transactions &amp; Bill Reminders
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Use &ldquo;Log Paid&rdquo; or &ldquo;Log Income&rdquo; to record this cycle automatically and advance the next due date.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'bill', label: 'Bills' },
                  { id: 'recurring_expense', label: 'Expenses' },
                  { id: 'recurring_income', label: 'Income' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    kindFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onAddRecurring}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Item</span>
            </button>
          </div>
        </div>

        {filteredRecurring.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              {recurringItems.length === 0
                ? 'No bills or recurring items added yet'
                : 'No items match the selected filter'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Add rent, Wi-Fi, electricity bills, SIP subscriptions, or monthly salary to receive due reminders and log them in one click.
            </p>
            {recurringItems.length === 0 && (
              <button
                type="button"
                onClick={onAddRecurring}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Bill or Recurring Item</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {filteredRecurring.map((item) => {
              const kindMeta = KIND_LABELS[item.kind];
              const dueBadge = getDueBadge(item.nextDueDate, item.isActive);
              const isIncome = item.kind === 'recurring_income';
              const accountName = item.accountId
                ? accountMap.get(item.accountId)
                : null;
              const categoryName = isIncome
                ? getIncomeCategoryMeta(item.category).name
                : categoryMap.get(resolveCategoryId(item.category, categoryMap))?.name ??
                  'Other';
              const isBusy = busyItemId === item.id;

              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${kindMeta.badgeClass}`}
                      >
                        {kindMeta.label}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${dueBadge.badgeClass}`}
                      >
                        {dueBadge.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      <span className="capitalize">{item.frequency}</span> ·{' '}
                      {categoryName}
                      {accountName ? ` · ${accountName}` : ''}
                      {item.lastProcessedDate
                        ? ` · Last logged ${formatDisplayDate(item.lastProcessedDate)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        isIncome ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {isIncome ? '+' : ''}
                      {formatINR(item.amount)}
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleRunRecurring(item)}
                      disabled={isBusy || Boolean(busyItemId) || !item.isActive}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{isIncome ? 'Log Income' : 'Mark Paid'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditRecurring(item)}
                      aria-label={`Edit ${item.title}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecurring(item)}
                      aria-label={`Delete ${item.title}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Financial Goals */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Financial Savings Goals
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Build your emergency fund or save for major purchases step by step.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddGoal}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Goal</span>
          </button>
        </div>

        {goals.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              No savings goals created yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Create a goal such as an Emergency Fund, Travel Fund, or Home Down Payment and record contributions as you save.
            </p>
            <button
              type="button"
              onClick={onAddGoal}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create First Goal</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {goals.map((goal) => {
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
                  : 0;
              const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
              const isCompleted =
                goal.targetAmount > 0 && goal.currentAmount >= goal.targetAmount;

              return (
                <div
                  key={goal.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    isCompleted
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-800">
                          {isCompleted ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <PiggyBank className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {goal.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {goal.targetDate
                              ? `Target: ${formatDisplayDate(goal.targetDate)}`
                              : 'No target date'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditGoal(goal)}
                          aria-label={`Edit ${goal.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal)}
                          aria-label={`Delete ${goal.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                          {formatINR(goal.currentAmount)}
                        </span>
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          of {formatINR(goal.targetAmount)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isCompleted ? 'bg-emerald-600' : 'bg-teal-700'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {isCompleted
                        ? 'Goal achieved!'
                        : `${formatINR(remaining)} left`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onContributeGoal(goal)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Contribute</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Loans & EMI Tracker */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Loans &amp; EMI Tracker
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Click &ldquo;Pay EMI&rdquo; to reduce remaining principal and log the monthly payment as an expense automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddLoan}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Loan / EMI</span>
          </button>
        </div>

        {loans.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <p className="text-sm font-medium text-slate-800">
              No loans or EMIs tracked yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Track home, car, bike, education, or consumer EMIs with interest calculation, payoff progress, and monthly due reminders.
            </p>
            <button
              type="button"
              onClick={onAddLoan}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add First Loan or EMI</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {loans.map((loan) => {
              const isPaidOff = loan.remainingBalance <= 0;
              const paidPct =
                loan.principal > 0
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(
                          ((loan.principal - loan.remainingBalance) / loan.principal) *
                            100
                        )
                      )
                    )
                  : 0;
              const accountName = loan.accountId
                ? accountMap.get(loan.accountId)
                : null;
              const isPaying = busyLoanId === loan.id;

              return (
                <div
                  key={loan.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    isPaidOff
                      ? 'border-emerald-200 bg-emerald-50/20'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">
                            {loan.title}
                          </p>
                          {isPaidOff && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Paid Off
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {loan.lender || 'Personal Lender'} · {loan.interestRate}% p.a.
                          {accountName ? ` · ${accountName}` : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditLoan(loan)}
                          aria-label={`Edit ${loan.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLoan(loan)}
                          aria-label={`Delete ${loan.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                      <div>
                        <p className="text-[11px] text-slate-500">Remaining</p>
                        <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                          {formatINR(loan.remainingBalance)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Monthly EMI</p>
                        <p className="mt-0.5 font-mono font-semibold text-teal-800 tabular-nums">
                          {formatINR(loan.emiAmount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">EMIs Paid</p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-700 tabular-nums">
                          {loan.paidEmis} / {loan.tenureMonths}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Principal repaid</span>
                        <span className="font-semibold tabular-nums">{paidPct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full ${
                            isPaidOff ? 'bg-emerald-600' : 'bg-sky-600'
                          }`}
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      {loan.nextDueDate
                        ? `Next EMI: ${formatDisplayDate(loan.nextDueDate)}`
                        : isPaidOff
                          ? 'Completed'
                          : 'No due date set'}
                    </span>

                    {!isPaidOff && (
                      <button
                        type="button"
                        onClick={() => void handlePayEmi(loan)}
                        disabled={isPaying}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {isPaying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Pay EMI ({formatINR(loan.emiAmount)})</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
