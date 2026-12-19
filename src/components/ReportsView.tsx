import { useMemo, useState } from 'react';
import {
  CalendarRange,
  Download,
  FileText,
  Filter,
} from 'lucide-react';
import { DateRangeFilter, DateRangePreset, Expense } from '../types/expense';
import { DatePicker } from './DatePicker';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  getPresetDateRange,
} from '../utils/formatters';

interface ReportsViewProps {
  monthKey: string;
  allExpenses: Expense[];
  onExportDateRangeReport: (payload: {
    from: string;
    to: string;
    label: string;
    expenses: Expense[];
  }) => void;
  onExportYearlyReport: () => void;
  onExportPdfReport: (payload: {
    title: string;
    periodLabel: string;
    expenses: Expense[];
  }) => void;
}

const PRESET_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: 'month', label: 'Selected Month' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'year', label: 'This Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
];

export function ReportsView({
  monthKey,
  allExpenses,
  onExportDateRangeReport,
  onExportYearlyReport,
  onExportPdfReport,
}: ReportsViewProps) {
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: 'month',
    from: '',
    to: '',
  });

  const monthLabel = formatMonthLabel(monthKey);
  const selectedYear = monthKey.slice(0, 4);

  const activeRange = useMemo(() => {
    if (dateFilter.preset === 'custom') {
      const { from, to } = dateFilter;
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
    return allExpenses.filter((exp) => {
      if (activeRange.from && exp.date < activeRange.from) return false;
      if (activeRange.to && exp.date > activeRange.to) return false;
      return true;
    });
  }, [allExpenses, activeRange]);

  const periodTotal = useMemo(
    () => periodExpenses.reduce((sum, e) => sum + e.amount, 0),
    [periodExpenses]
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
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Financial Reports
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Choose a date range and download your Period CSV, Yearly Report CSV, or PDF expense statement in INR (₹).
          </p>
        </div>

        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Filter className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Period</span>
            </span>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Report date range presets"
            >
              {PRESET_OPTIONS.map((opt) => {
                const isActive = dateFilter.preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePresetClick(opt.id)}
                    aria-pressed={isActive}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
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
              <div className="min-w-[160px]">
                <label
                  htmlFor="report-date-from"
                  className="block text-[11px] font-medium text-slate-500"
                >
                  From Date
                </label>
                <DatePicker
                  id="report-date-from"
                  value={dateFilter.from}
                  max={dateFilter.to || undefined}
                  onChange={(next) =>
                    setDateFilter((prev) => ({ ...prev, from: next }))
                  }
                  ariaLabel="From Date"
                  className="mt-1 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus-visible:border-teal-700 focus-visible:outline-none"
                />
              </div>
              <div className="min-w-[160px]">
                <label
                  htmlFor="report-date-to"
                  className="block text-[11px] font-medium text-slate-500"
                >
                  To Date
                </label>
                <DatePicker
                  id="report-date-to"
                  value={dateFilter.to}
                  min={dateFilter.from || undefined}
                  onChange={(next) =>
                    setDateFilter((prev) => ({ ...prev, to: next }))
                  }
                  ariaLabel="To Date"
                  className="mt-1 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus-visible:border-teal-700 focus-visible:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => handlePresetClick('month')}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
              >
                Reset to Month
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Selected Period
            </p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">
              {activeRange.label}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Transactions Included
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {periodExpenses.length}{' '}
              {periodExpenses.length === 1 ? 'entry' : 'entries'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Period Spend Total
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {formatINR(periodTotal)}
            </p>
          </div>
        </div>
      </section>

      <section
        aria-label="Downloadable reports"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              Export Period CSV
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Download all expenses from {activeRange.label} in a clean UTF-8 CSV spreadsheet.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onExportDateRangeReport({
                from: activeRange.from,
                to: activeRange.to,
                label: activeRange.label,
                expenses: periodExpenses,
              })
            }
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-4 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100/80"
          >
            <Download className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Export Period CSV</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <CalendarRange className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              Yearly Report ({selectedYear})
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Download your full-year {selectedYear} CSV breakdown with monthly totals and category summaries.
            </p>
          </div>
          <button
            type="button"
            onClick={onExportYearlyReport}
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <CalendarRange className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Yearly Report ({selectedYear})</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              Download PDF (.pdf)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Generate a formatted PDF Financial Expense Statement for {activeRange.label}.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onExportPdfReport({
                title: 'Financial Expense Statement',
                periodLabel: activeRange.label,
                expenses: periodExpenses,
              })
            }
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>Download PDF (.pdf)</span>
          </button>
        </div>
      </section>
    </div>
  );
}
