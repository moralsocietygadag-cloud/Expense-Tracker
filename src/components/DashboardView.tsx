import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Clock,
  CreditCard,
  Filter,
  Landmark,
  Minus,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { resolveCategoryId } from '../constants/categories';
import { DatePicker } from './DatePicker';
import {
  AccountWithBalance,
  CashFlowSummary,
  Category,
  CategorySlice,
  DateRangeFilter,
  DateRangePreset,
  Expense,
  UpcomingDueReminder,
} from '../types/expense';
import { computeSpendingForecast } from '../utils/analytics';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  formatPercentDelta,
  getCurrentMonthKey,
  getDaysInMonth,
  getPresetDateRange,
  getPreviousMonthKey,
  getTodayISO,
} from '../utils/formatters';
import { BudgetProgressCard } from './BudgetProgressCard';

interface DashboardViewProps {
  monthKey: string;
  monthExpenses: Expense[];
  allExpenses: Expense[];
  categories: Category[];
  accounts?: AccountWithBalance[];
  cashFlow?: CashFlowSummary | null;
  upcomingReminders?: UpcomingDueReminder[];
  budgetAmount: number | null;
  categoryBudgets?: Record<string, number>;
  availableBalance: number | null;
  onOpenBudgetModal: () => void;
  onOpenCategoryBudgetModal?: (categoryId: string) => void;
  onClearBudget: () => void;
  onOpenBalanceModal: () => void;
  onOpenAccounts?: () => void;
  onOpenPlanning?: () => void;
  onAddIncome?: () => void;
}

const PRESET_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'month', label: 'Selected Month' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
];

export function DashboardView({
  monthKey,
  monthExpenses,
  allExpenses,
  categories,
  accounts = [],
  cashFlow = null,
  upcomingReminders = [],
  budgetAmount,
  categoryBudgets = {},
  availableBalance,
  onOpenBudgetModal,
  onOpenCategoryBudgetModal,
  onClearBudget,
  onOpenBalanceModal,
  onOpenAccounts,
  onOpenPlanning,
  onAddIncome,
}: DashboardViewProps) {
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: 'month',
    from: '',
    to: '',
  });

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const todayISO = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();
  const selectedYear = monthKey.slice(0, 4);
  const monthLabel = formatMonthLabel(monthKey);
  const isCurrentMonth = monthKey === currentMonthKey;

  const todayExpenses = useMemo(
    () => allExpenses.filter((e) => e.date === todayISO),
    [allExpenses, todayISO]
  );
  const todayTotal = useMemo(
    () => todayExpenses.reduce((sum, e) => sum + e.amount, 0),
    [todayExpenses]
  );

  const monthTotal = useMemo(
    () => monthExpenses.reduce((sum, e) => sum + e.amount, 0),
    [monthExpenses]
  );

  const prevMonthKey = getPreviousMonthKey(monthKey);
  const prevMonthTotal = useMemo(
    () =>
      allExpenses
        .filter((e) => e.date.startsWith(prevMonthKey))
        .reduce((sum, e) => sum + e.amount, 0),
    [allExpenses, prevMonthKey]
  );
  const momDelta = formatPercentDelta(monthTotal, prevMonthTotal);
  const momDiffAmount = monthTotal - prevMonthTotal;

  const yearExpenses = useMemo(
    () => allExpenses.filter((e) => e.date.startsWith(`${selectedYear}-`)),
    [allExpenses, selectedYear]
  );
  const yearTotal = useMemo(
    () => yearExpenses.reduce((sum, e) => sum + e.amount, 0),
    [yearExpenses]
  );

  const allTimeTotal = useMemo(
    () => allExpenses.reduce((sum, e) => sum + e.amount, 0),
    [allExpenses]
  );

  const activeRange = useMemo(() => {
    if (dateFilter.preset === 'custom') {
      const from = dateFilter.from;
      const to = dateFilter.to;
      const label =
        from && to
          ? `${formatDisplayDate(from)} – ${formatDisplayDate(to)}`
          : from
            ? `From ${formatDisplayDate(from)}`
            : to
              ? `Until ${formatDisplayDate(to)}`
              : 'Custom Range (All Dates)';
      return { from, to, label };
    }
    return getPresetDateRange(dateFilter.preset, monthKey);
  }, [dateFilter, monthKey]);

  const periodExpenses = useMemo(() => {
    if (dateFilter.preset === 'month') {
      return monthExpenses;
    }
    return allExpenses.filter((exp) => {
      if (activeRange.from && exp.date < activeRange.from) return false;
      if (activeRange.to && exp.date > activeRange.to) return false;
      return true;
    });
  }, [allExpenses, monthExpenses, dateFilter.preset, activeRange]);

  const periodTotal = useMemo(
    () => periodExpenses.reduce((sum, e) => sum + e.amount, 0),
    [periodExpenses]
  );

  const daysInMonth = getDaysInMonth(monthKey);
  const elapsedDaysInMonth =
    monthKey === currentMonthKey
      ? Math.max(1, Number(todayISO.slice(8, 10)))
      : daysInMonth;
  const avgDailyExpense =
    monthTotal > 0 ? monthTotal / elapsedDaysInMonth : 0;

  const uniqueActiveDays = new Set(monthExpenses.map((e) => e.date)).size;
  const avgPerActiveDay = uniqueActiveDays > 0 ? monthTotal / uniqueActiveDays : 0;

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const exp of periodExpenses) {
      const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
      const prev = map.get(resolvedId) ?? { total: 0, count: 0 };
      map.set(resolvedId, {
        total: prev.total + exp.amount,
        count: prev.count + 1,
      });
    }
    return map;
  }, [periodExpenses, categoryMap]);

  const slices: CategorySlice[] = useMemo(
    () =>
      Array.from(categoryTotals.entries())
        .map(([catId, stats]) => {
          const cat = categoryMap.get(catId) ?? {
            id: catId,
            name: 'Other',
            color: '#475569',
            isDefault: true,
          };
          return {
            category: cat,
            total: stats.total,
            count: stats.count,
            percentage: periodTotal > 0 ? (stats.total / periodTotal) * 100 : 0,
          };
        })
        .sort((a, b) => b.total - a.total),
    [categoryTotals, categoryMap, periodTotal]
  );

  const topSlice = slices[0] ?? null;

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
  const totalCardDues = useMemo(
    () => creditCards.reduce((s, c) => s + c.creditUsed, 0),
    [creditCards]
  );

  const netBalance =
    availableBalance !== null
      ? availableBalance - allTimeTotal
      : liquidAccounts.length > 0
        ? totalLiquidBalance
        : budgetAmount && budgetAmount > 0
          ? budgetAmount - monthTotal
          : null;
  const balanceTitle =
    availableBalance !== null
      ? 'Total Available Balance'
      : liquidAccounts.length > 0
        ? 'Accounts Liquid Balance'
        : budgetAmount && budgetAmount > 0
          ? `Remaining Budget (${monthLabel})`
          : 'All-Time Tracked Spend';
  const balanceHeroValue =
    netBalance !== null ? formatINR(netBalance) : formatINR(allTimeTotal);
  const balanceUtilization =
    availableBalance !== null && availableBalance > 0
      ? Math.min(100, Math.round((allTimeTotal / availableBalance) * 100))
      : liquidAccounts.length === 0 && budgetAmount && budgetAmount > 0
        ? Math.min(100, Math.round((monthTotal / budgetAmount) * 100))
        : null;

  const yearActiveMonths = new Set(yearExpenses.map((e) => e.date.slice(0, 7)))
    .size;
  const yearlyMonthlyRunRate =
    yearActiveMonths > 0 ? yearTotal / yearActiveMonths : 0;

  const forecast = useMemo(
    () =>
      computeSpendingForecast({
        monthKey,
        monthExpenses,
        allExpenses,
        categories,
        monthlyBudget: budgetAmount,
        categoryBudgets,
      }),
    [monthKey, monthExpenses, allExpenses, categories, budgetAmount, categoryBudgets]
  );

  function handlePresetClick(preset: DateRangePreset) {
    if (preset === 'custom') {
      const fallbackRange = getPresetDateRange('30d', monthKey);
      setDateFilter((prev) => ({
        preset: 'custom',
        from: prev.from || fallbackRange.from,
        to: prev.to || fallbackRange.to,
      }));
      return;
    }
    setDateFilter({ preset, from: '', to: '' });
  }

  return (
    <div className="space-y-6">
      {/* Proactive Spending Alerts Banner */}
      {forecast.alerts.length > 0 && (
        <section
          aria-label="Active spending alerts"
          className="space-y-2.5 print:hidden"
        >
          {forecast.alerts.slice(0, 3).map((alert) => {
            const isDanger = alert.severity === 'danger';
            return (
              <div
                key={alert.id}
                role="alert"
                className={`flex flex-col gap-2.5 rounded-2xl border px-4 py-3.5 text-sm shadow-xs sm:flex-row sm:items-center sm:justify-between ${
                  isDanger
                    ? 'border-rose-200/90 bg-rose-50/90 text-rose-950'
                    : 'border-amber-200/90 bg-amber-50/90 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      isDanger ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold sm:text-sm">
                      {alert.title}
                    </p>
                    <p className="text-xs opacity-85">{alert.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (alert.scope === 'category' && alert.categoryId && onOpenCategoryBudgetModal) {
                      onOpenCategoryBudgetModal(alert.categoryId);
                    } else {
                      onOpenBudgetModal();
                    }
                  }}
                  className={`self-start rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap sm:self-auto ${
                    isDanger
                      ? 'border-rose-300 bg-white text-rose-800 hover:bg-rose-100'
                      : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  Adjust Limit
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Upcoming Bills & Loan EMI Reminders Banner */}
      {upcomingReminders.length > 0 && (
        <section
          aria-label="Upcoming bills and EMI reminders"
          className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 to-orange-50/60 px-4 py-3.5 text-sm text-amber-950 shadow-xs print:hidden"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <Repeat className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold sm:text-sm">
                  {upcomingReminders.length}{' '}
                  {upcomingReminders.length === 1
                    ? 'bill or EMI reminder due soon'
                    : 'bills & EMIs due soon'}
                </p>
                <p className="text-xs text-amber-900/90">
                  {upcomingReminders
                    .slice(0, 3)
                    .map((r) => {
                      const dueTxt =
                        r.daysUntilDue < 0
                          ? `overdue by ${Math.abs(r.daysUntilDue)}d`
                          : r.daysUntilDue === 0
                            ? 'due today'
                            : `due in ${r.daysUntilDue}d`;
                      return `${r.title} (${formatINR(r.amount)}, ${dueTxt})`;
                    })
                    .join(' · ')}
                </p>
              </div>
            </div>
            {onOpenPlanning && (
              <button
                type="button"
                onClick={onOpenPlanning}
                className="self-start rounded-full border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap sm:self-auto"
              >
                Open Planning
              </button>
            )}
          </div>
        </section>
      )}

      {/* Date Range Filter Bar */}
      <section
        aria-label="Date range filter"
        className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs print:hidden"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 pl-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            <Filter className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span>Period</span>
          </span>

          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Dashboard date range presets"
          >
            {PRESET_OPTIONS.map((opt) => {
              const isActive = dateFilter.preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePresetClick(opt.id)}
                  aria-pressed={isActive}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0B0F17] text-white shadow-xs'
                      : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {opt.id === 'month' ? monthLabel : opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {dateFilter.preset === 'custom' && (
          <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
            <div className="min-w-[165px]">
              <label
                htmlFor="dash-date-from"
                className="block text-[11px] font-medium text-slate-500"
              >
                From Date
              </label>
              <DatePicker
                id="dash-date-from"
                value={dateFilter.from}
                max={dateFilter.to || undefined}
                onChange={(next) =>
                  setDateFilter((prev) => ({ ...prev, from: next }))
                }
                ariaLabel="From Date"
                className="mt-1 h-9 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-800 hover:bg-white focus-visible:border-emerald-600 focus-visible:outline-none"
              />
            </div>
            <div className="min-w-[165px]">
              <label
                htmlFor="dash-date-to"
                className="block text-[11px] font-medium text-slate-500"
              >
                To Date
              </label>
              <DatePicker
                id="dash-date-to"
                value={dateFilter.to}
                min={dateFilter.from || undefined}
                onChange={(next) =>
                  setDateFilter((prev) => ({ ...prev, to: next }))
                }
                ariaLabel="To Date"
                className="mt-1 h-9 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-medium text-slate-800 hover:bg-white focus-visible:border-emerald-600 focus-visible:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => handlePresetClick('month')}
              className="h-9 rounded-full border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
            >
              Reset to Month
            </button>
          </div>
        )}
      </section>

      {/* Row 1: CRED Obsidian Hero Card + Groww Monthly Comparison Card */}
      <section
        aria-label="Total balance overview and monthly comparison"
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        <article className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-[#0B0F17] p-6 text-white shadow-lg shadow-slate-900/10 lg:col-span-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.22),transparent_55%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-teal-500/10 blur-3xl"
          />

          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{balanceTitle}</span>
              </div>
              <p className="mt-4 font-mono text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
                {balanceHeroValue}
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                {availableBalance !== null
                  ? netBalance !== null && netBalance < 0
                    ? `Over allocated funds of ${formatINR(availableBalance)}`
                    : `From ${formatINR(availableBalance)} configured funds`
                  : liquidAccounts.length > 0
                    ? `Across ${liquidAccounts.length} bank/cash/wallet ${liquidAccounts.length === 1 ? 'account' : 'accounts'}${creditCards.length > 0 ? ` · Card dues: ${formatINR(totalCardDues)}` : ''}`
                    : budgetAmount && budgetAmount > 0
                      ? `Budget target: ${formatINR(budgetAmount)} · Spent ${formatINR(monthTotal)}`
                      : 'Set your available funds or monthly budget to track remaining balance'}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenBalanceModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-white transition-all hover:bg-white/15 print:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>{availableBalance !== null ? 'Edit Balance' : 'Set Balance'}</span>
            </button>
          </div>

          {balanceUtilization !== null && (
            <div className="relative mt-5">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span className="uppercase tracking-wider text-[10px] font-semibold text-slate-400">
                  Funds Utilized
                </span>
                <span className="font-mono font-semibold tabular-nums text-emerald-300">
                  {balanceUtilization}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    balanceUtilization >= 95
                      ? 'bg-rose-400'
                      : balanceUtilization >= 75
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${balanceUtilization}%` }}
                />
              </div>
            </div>
          )}

          <div className="relative mt-6 grid grid-cols-3 gap-2 sm:gap-2.5">
            <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2.5 sm:px-3.5">
              <p className="truncate text-[9px] font-medium uppercase tracking-wide text-slate-400 sm:text-[10px] sm:tracking-wider">
                Period Spend
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                {formatINR(periodTotal)}
              </p>
            </div>
            <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2.5 sm:px-3.5">
              <p className="truncate text-[9px] font-medium uppercase tracking-wide text-slate-400 sm:text-[10px] sm:tracking-wider">
                All-Time
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                {formatINR(allTimeTotal)}
              </p>
            </div>
            <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2.5 sm:px-3.5">
              <p className="truncate text-[9px] font-medium uppercase tracking-wide text-slate-400 sm:text-[10px] sm:tracking-wider">
                Entries
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-emerald-300 tabular-nums">
                {allExpenses.length} total
              </p>
            </div>
          </div>
        </article>

        <article className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Monthly Comparison
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                  momDelta.direction === 'up'
                    ? 'border-rose-200/80 bg-rose-50 text-rose-700'
                    : momDelta.direction === 'down'
                      ? 'border-emerald-200/80 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {momDelta.direction === 'up' ? (
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : momDelta.direction === 'down' ? (
                  <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{momDelta.label}</span>
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3.5">
                <p className="truncate text-[11px] font-medium text-slate-500">
                  {monthLabel}
                </p>
                <p className="mt-1 truncate font-mono text-lg font-bold text-slate-900 tabular-nums sm:text-xl">
                  {formatINR(monthTotal)}
                </p>
              </div>
              <div className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5">
                <p className="truncate text-[11px] font-medium text-slate-500">
                  {formatMonthLabel(prevMonthKey)}
                </p>
                <p className="mt-1 truncate font-mono text-lg font-semibold text-slate-600 tabular-nums sm:text-xl">
                  {formatINR(prevMonthTotal)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Net change vs last month</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  momDiffAmount > 0
                    ? 'text-rose-600'
                    : momDiffAmount < 0
                      ? 'text-emerald-600'
                      : 'text-slate-700'
                }`}
              >
                {momDiffAmount > 0 ? '+' : momDiffAmount < 0 ? '-' : ''}
                {formatINR(Math.abs(momDiffAmount))}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200/60 pt-2">
              <span className="text-slate-500">Top category ({activeRange.label})</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                {topSlice ? (
                  <>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: topSlice.category.color }}
                      aria-hidden="true"
                    />
                    <span>{topSlice.category.name}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      ({topSlice.percentage.toFixed(0)}%)
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
          </div>
        </article>
      </section>

      {(accounts.length > 0 || (cashFlow && cashFlow.monthIncome > 0)) && (
        <section
          aria-label="Income and accounts snapshot"
          className="grid grid-cols-1 gap-3.5 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800/80">
              Income ({monthLabel})
            </p>
            <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
              {formatINR(cashFlow?.monthIncome ?? 0)}
            </p>
            {onAddIncome && (
              <button
                type="button"
                onClick={onAddIncome}
                className="mt-1.5 text-[11px] font-semibold text-emerald-800 hover:underline"
              >
                + Record Income
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Net Cash Flow
            </p>
            <p
              className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                (cashFlow?.netSavings ?? 0) >= 0 ? 'text-slate-900' : 'text-rose-600'
              }`}
            >
              {(cashFlow?.netSavings ?? 0) > 0 ? '+' : ''}
              {formatINR(cashFlow?.netSavings ?? 0)}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {cashFlow?.savingsRatePct !== null && cashFlow?.savingsRatePct !== undefined
                ? `Savings rate: ${Math.round(cashFlow.savingsRatePct)}%`
                : 'Income minus expenses'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Bank &amp; Wallets
              </p>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-sky-700">
                <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {formatINR(totalLiquidBalance)}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {liquidAccounts.length} active{' '}
              {liquidAccounts.length === 1 ? 'account' : 'accounts'}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-amber-100 bg-amber-50/40 p-4">
            <div>
              <div className="flex items-center justify-between gap-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900/80">
                  Credit Card Dues
                </p>
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatINR(totalCardDues)}
              </p>
            </div>
            {onOpenAccounts && (
              <button
                type="button"
                onClick={onOpenAccounts}
                className="mt-1.5 self-start text-[11px] font-semibold text-amber-900 hover:underline"
              >
                Manage Accounts &amp; Cards →
              </button>
            )}
          </div>
        </section>
      )}

      {/* Row 2: 4 Tactile Groww-Style Metric Cards */}
      <section
        aria-label="Core expense metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <article className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Today&apos;s Expenses
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition-transform group-hover:scale-105">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(todayTotal)}
          </p>
          <p className="mt-2 inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
            {todayExpenses.length}{' '}
            {todayExpenses.length === 1 ? 'txn' : 'txns'} ·{' '}
            {formatDisplayDate(todayISO)}
          </p>
        </article>

        <article className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {isCurrentMonth ? 'This Month' : 'Selected Month'}
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 transition-transform group-hover:scale-105">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(monthTotal)}
          </p>
          <p className="mt-2 inline-flex max-w-full truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
            {monthLabel} · {monthExpenses.length}{' '}
            {monthExpenses.length === 1 ? 'txn' : 'txns'}
          </p>
        </article>

        <article className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Yearly ({selectedYear})
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 transition-transform group-hover:scale-105">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(yearTotal)}
          </p>
          <p className="mt-2 inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
            {yearExpenses.length}{' '}
            {yearExpenses.length === 1 ? 'txn' : 'txns'} · Avg{' '}
            {formatINR(yearlyMonthlyRunRate)}/mo
          </p>
        </article>

        <article className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-200 hover:shadow-md">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Daily Spend Pace
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 transition-transform group-hover:scale-105">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(avgDailyExpense)}
          </p>
          <p className="mt-2 inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
            {uniqueActiveDays > 0
              ? `Active avg: ${formatINR(avgPerActiveDay)} (${uniqueActiveDays}d)`
              : `Across ${elapsedDaysInMonth} days in ${monthLabel}`}
          </p>
        </article>
      </section>

      {/* Monthly Budget Progress */}
      <BudgetProgressCard
        monthKey={monthKey}
        monthSpent={monthTotal}
        budgetAmount={budgetAmount}
        onOpenBudgetModal={onOpenBudgetModal}
        onClearBudget={onClearBudget}
      />

      {/* Smart Spending Analysis & Predictions */}
      <section
        aria-label="Spending analysis and predictions"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B0F17] text-emerald-300 shadow-xs">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Spending Analysis &amp; Predictions · {monthLabel}
              </h2>
              <p className="text-xs text-slate-500">
                Live pace projection and category trend insights
              </p>
            </div>
          </div>
          {forecast.safeDailyAllowance !== null && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 font-mono text-xs font-semibold text-emerald-800 tabular-nums">
              Safe daily pace: {formatINR(forecast.safeDailyAllowance)}/day ({forecast.remainingDays}d left)
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {forecast.isCurrentMonth
                ? 'Projected Month Spend'
                : 'Final Month Spend'}
            </p>
            <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
              {formatINR(forecast.projectedMonthTotal)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600">
              {forecast.projectedDeltaVsBudget !== null
                ? forecast.projectedDeltaVsBudget > 0
                  ? `Pacing ${formatINR(forecast.projectedDeltaVsBudget)} above monthly budget`
                  : `Pacing ${formatINR(Math.abs(forecast.projectedDeltaVsBudget))} under budget`
                : `Based on ${forecast.elapsedDays} of ${forecast.daysInMonth} days`}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Category Trend vs 3-Mo Avg
            </p>
            {forecast.categorySpikes.length > 0 ? (
              <>
                <p className="mt-2 text-base font-bold text-rose-600">
                  {forecast.categorySpikes[0].category.name} +{Math.round(forecast.categorySpikes[0].deltaPercent)}%
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {formatINR(forecast.categorySpikes[0].currentTotal)} vs avg {formatINR(forecast.categorySpikes[0].priorAvg)}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-base font-bold text-emerald-600">
                  Steady category pace
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  No unusual spikes detected vs prior months
                </p>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Largest Entry &amp; Weekend Share
            </p>
            {forecast.largestExpense ? (
              <>
                <p className="mt-2 truncate font-mono text-base font-bold text-slate-900 tabular-nums">
                  {formatINR(forecast.largestExpense.amount)} · {forecast.largestExpense.name}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {forecast.weekendSharePct.toFixed(0)}% of month spent on weekends
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-base font-semibold text-slate-700">—</p>
                <p className="mt-1.5 text-xs text-slate-500">
                  No expenses logged in {monthLabel} yet
                </p>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
