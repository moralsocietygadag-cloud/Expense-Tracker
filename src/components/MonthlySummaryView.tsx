import { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
} from 'lucide-react';
import { resolveCategoryId } from '../constants/categories';
import { Category, Expense } from '../types/expense';
import { computeAnnualSummary } from '../utils/analytics';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  getDaysInMonth,
} from '../utils/formatters';
import { BudgetProgressCard } from './BudgetProgressCard';

interface MonthlySummaryViewProps {
  monthKey: string;
  availableMonths: string[];
  onChangeMonth: (month: string) => void;
  monthExpenses: Expense[];
  allExpenses: Expense[];
  categories: Category[];
  budgetAmount: number | null;
  onAddExpense: () => void;
  onOpenBudgetModal: () => void;
  onClearBudget: () => void;
  onExportMonthlyReport: () => void;
  onExportYearlyReport: () => void;
  onExportExcelReport: (payload: {
    title: string;
    periodLabel: string;
    expenses: Expense[];
    budget?: number | null;
  }) => void;
  onExportPdfReport: (payload: {
    title: string;
    periodLabel: string;
    expenses: Expense[];
    budget?: number | null;
  }) => void;
  onPrintSummary: () => void;
}

export function MonthlySummaryView({
  monthKey,
  availableMonths,
  onChangeMonth,
  monthExpenses,
  allExpenses,
  categories,
  budgetAmount,
  onAddExpense,
  onOpenBudgetModal,
  onClearBudget,
  onExportMonthlyReport,
  onExportYearlyReport,
  onExportExcelReport,
  onExportPdfReport,
  onPrintSummary,
}: MonthlySummaryViewProps) {
  const [reportScope, setReportScope] = useState<'monthly' | 'annual'>('monthly');
  const [annualMode, setAnnualMode] = useState<'calendar' | 'fy'>('calendar');
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    Number(monthKey.slice(0, 4)) || new Date().getFullYear()
  );

  const availableYears = useMemo(() => {
    const years = new Set<number>([
      new Date().getFullYear(),
      Number(monthKey.slice(0, 4)) || new Date().getFullYear(),
    ]);
    for (const exp of allExpenses) {
      const y = Number(exp.date.slice(0, 4));
      const m = Number(exp.date.slice(5, 7));
      if (Number.isFinite(y) && y > 1990) {
        years.add(y);
        // Jan-Mar expenses also belong to the previous year's Indian FY (Apr Y-1 to Mar Y)
        if (m >= 1 && m <= 3) {
          years.add(y - 1);
        }
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [allExpenses, monthKey]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const totalSpent = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
  const daysInMonth = getDaysInMonth(monthKey);
  const avgPerDay = totalSpent / daysInMonth;

  const highestExpense =
    monthExpenses.length > 0
      ? monthExpenses.reduce(
          (max, e) => (e.amount > max.amount ? e : max),
          monthExpenses[0]
        )
      : null;

  const categoryBreakdown = Array.from(
    monthExpenses.reduce((acc, exp) => {
      const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
      const prev = acc.get(resolvedId) ?? { total: 0, count: 0 };
      acc.set(resolvedId, {
        total: prev.total + exp.amount,
        count: prev.count + 1,
      });
      return acc;
    }, new Map<string, { total: number; count: number }>())
  )
    .map(([categoryId, stats]) => {
      const category = categoryMap.get(categoryId) ?? {
        id: categoryId,
        name: 'Other',
        color: '#475569',
        isDefault: true,
      };
      return {
        category,
        total: stats.total,
        count: stats.count,
        share: totalSpent > 0 ? (stats.total / totalSpent) * 100 : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  const annualSummary = useMemo(
    () =>
      computeAnnualSummary({
        mode: annualMode,
        year: selectedYear,
        allExpenses,
        categories,
      }),
    [annualMode, selectedYear, allExpenses, categories]
  );

  const monthLabel = formatMonthLabel(monthKey);
  const selectedMonthYear = monthKey.slice(0, 4);

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {reportScope === 'monthly'
                  ? 'Monthly Financial Report'
                  : 'Annual Financial Report'}
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                {reportScope === 'monthly'
                  ? `Detailed spending report for ${monthLabel}`
                  : `Full 12-month statement for ${annualSummary.periodLabel}`}
              </p>
            </div>

            <div
              className="inline-flex rounded-lg bg-slate-100 p-1 print:hidden"
              role="group"
              aria-label="Report period scope"
            >
              <button
                type="button"
                onClick={() => setReportScope('monthly')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  reportScope === 'monthly'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setReportScope('annual')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  reportScope === 'annual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Annual
              </button>
            </div>
          </div>

          {reportScope === 'monthly' ? (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <select
                  value={monthKey}
                  onChange={(e) => onChangeMonth(e.target.value)}
                  aria-label="Select month for summary"
                  className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={onExportMonthlyReport}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onExportExcelReport({
                    title: 'Monthly Financial Report',
                    periodLabel: monthLabel,
                    expenses: monthExpenses,
                    budget: budgetAmount,
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Excel</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onExportPdfReport({
                    title: 'Monthly Financial Report',
                    periodLabel: monthLabel,
                    expenses: monthExpenses,
                    budget: budgetAmount,
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={onExportYearlyReport}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span>{selectedMonthYear} CSV</span>
              </button>

              <button
                type="button"
                onClick={onPrintSummary}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div
                className="inline-flex rounded-lg bg-slate-100 p-1"
                role="group"
                aria-label="Annual calendar mode"
              >
                <button
                  type="button"
                  onClick={() => setAnnualMode('calendar')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    annualMode === 'calendar'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Calendar (Jan–Dec)
                </button>
                <button
                  type="button"
                  onClick={() => setAnnualMode('fy')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    annualMode === 'fy'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Indian FY (Apr–Mar)
                </button>
              </div>

              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Select year for annual report"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {annualMode === 'calendar'
                      ? String(y)
                      : `FY ${y}-${String(y + 1).slice(2)}`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  onExportExcelReport({
                    title: 'Annual Financial Report',
                    periodLabel: annualSummary.periodLabel,
                    expenses: annualSummary.filteredExpenses,
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onExportPdfReport({
                    title: 'Annual Financial Report',
                    periodLabel: annualSummary.periodLabel,
                    expenses: annualSummary.filteredExpenses,
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={onPrintSummary}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <span>Print</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {reportScope === 'monthly' ? (
        <>
          <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="p-5 sm:border-b sm:border-r sm:border-slate-200 lg:border-b-0 lg:border-r-0">
              <p className="text-xs font-medium text-slate-500">Total Spent</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(totalSpent)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{monthLabel}</p>
            </div>

            <div className="p-5 sm:border-b sm:border-slate-200 lg:border-b-0">
              <p className="text-xs font-medium text-slate-500">Transactions</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {monthExpenses.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {monthExpenses.length === 1 ? 'entry logged' : 'entries logged'}
              </p>
            </div>

            <div className="p-5 sm:border-r sm:border-slate-200 lg:border-r-0">
              <p className="text-xs font-medium text-slate-500">
                Daily Average ({daysInMonth} days)
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(avgPerDay)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Per calendar day</p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Highest Expense</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {highestExpense ? formatINR(highestExpense.amount) : '—'}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {highestExpense
                  ? `${highestExpense.name} · ${formatDisplayDate(highestExpense.date)}`
                  : 'No entries this month'}
              </p>
            </div>
          </section>

          <BudgetProgressCard
            monthKey={monthKey}
            monthSpent={totalSpent}
            budgetAmount={budgetAmount}
            onOpenBudgetModal={onOpenBudgetModal}
            onClearBudget={onClearBudget}
          />

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Category Summary
              </h3>
              <p className="mt-0.5 text-sm text-slate-500">
                How your {monthLabel} expenses divide across categories
              </p>
            </div>

            {categoryBreakdown.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-900">
                  No expenses recorded for {monthLabel}
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Add an expense dated in {monthLabel} to generate your monthly breakdown.
                </p>
                <button
                  type="button"
                  onClick={onAddExpense}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Expense</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3 text-right">Entries</th>
                      <th className="px-5 py-3">Share of Spending</th>
                      <th className="px-5 py-3 text-right">Total (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {categoryBreakdown.map((item) => (
                      <tr key={item.category.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-3.5 font-medium text-slate-900">
                          <span className="inline-flex items-center gap-2.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                              style={{ backgroundColor: item.category.color }}
                              aria-hidden="true"
                            />
                            <span>{item.category.name}</span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {item.count}
                        </td>
                        <td className="min-w-[180px] px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${item.total > 0 ? Math.max(2, item.share) : 0}%`,
                                  backgroundColor: item.category.color,
                                }}
                              />
                            </div>
                            <span className="w-12 text-right font-mono text-xs text-slate-600 tabular-nums">
                              {item.share.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <td className="px-5 py-3">Total for {monthLabel}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {monthExpenses.length}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums">
                        100.0%
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {formatINR(totalSpent)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="p-5 sm:border-b sm:border-r sm:border-slate-200 lg:border-b-0 lg:border-r-0">
              <p className="text-xs font-medium text-slate-500">Annual Total</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(annualSummary.totalSpent)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{annualSummary.periodLabel}</p>
            </div>

            <div className="p-5 sm:border-b sm:border-slate-200 lg:border-b-0">
              <p className="text-xs font-medium text-slate-500">Transactions</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {annualSummary.transactionCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Across {annualSummary.activeMonthsCount} active months
              </p>
            </div>

            <div className="p-5 sm:border-r sm:border-slate-200 lg:border-r-0">
              <p className="text-xs font-medium text-slate-500">Monthly Average</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatINR(annualSummary.monthlyAverage)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Per active month</p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-slate-500">Peak Month</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {annualSummary.highestMonth
                  ? formatINR(annualSummary.highestMonth.total)
                  : '—'}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {annualSummary.highestMonth
                  ? annualSummary.highestMonth.label
                  : 'No entries in period'}
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                12-Month Breakdown ({annualSummary.periodLabel})
              </h3>
              <p className="mt-0.5 text-sm text-slate-500">
                Click any month row to inspect its detailed monthly view
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Month</th>
                    <th className="px-5 py-3 text-right">Entries</th>
                    <th className="px-5 py-3 text-right">Share</th>
                    <th className="px-5 py-3 text-right">MoM Change</th>
                    <th className="px-5 py-3 text-right">Total (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {annualSummary.months.map((m) => (
                    <tr
                      key={m.monthKey}
                      tabIndex={0}
                      role="button"
                      aria-label={`Open ${m.label} monthly report`}
                      onClick={() => {
                        onChangeMonth(m.monthKey);
                        setReportScope('monthly');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onChangeMonth(m.monthKey);
                          setReportScope('monthly');
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700"
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-900">
                        {m.label}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {m.count}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {m.sharePct.toFixed(1)}%
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs tabular-nums">
                        {m.momPercent === null ? (
                          <span className="text-slate-400">—</span>
                        ) : m.momPercent > 0 ? (
                          <span className="text-rose-700">
                            +{Math.round(m.momPercent)}%
                          </span>
                        ) : (
                          <span className="text-emerald-700">
                            {Math.round(m.momPercent)}%
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(m.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {annualSummary.categoryBreakdown.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h3 className="text-base font-semibold text-slate-900">
                  Annual Category Summary ({annualSummary.periodLabel})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3 text-right">Entries</th>
                      <th className="px-5 py-3 text-right">Share</th>
                      <th className="px-5 py-3 text-right">Total (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {annualSummary.categoryBreakdown.map((item) => (
                      <tr key={item.category.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-3 font-medium text-slate-900">
                          <span className="inline-flex items-center gap-2.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                              style={{ backgroundColor: item.category.color }}
                              aria-hidden="true"
                            />
                            <span>{item.category.name}</span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {item.count}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {item.share.toFixed(1)}%
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
