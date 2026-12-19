import { AlertTriangle, CheckCircle2, Pencil, PiggyBank, Trash2 } from 'lucide-react';
import { formatINR, formatMonthLabel } from '../utils/formatters';

interface BudgetProgressCardProps {
  monthKey: string;
  monthSpent: number;
  budgetAmount: number | null;
  onOpenBudgetModal: () => void;
  onClearBudget: () => void;
}

export function BudgetProgressCard({
  monthKey,
  monthSpent,
  budgetAmount,
  onOpenBudgetModal,
  onClearBudget,
}: BudgetProgressCardProps) {
  const monthLabel = formatMonthLabel(monthKey);

  if (!budgetAmount || budgetAmount <= 0) {
    return (
      <section
        aria-label="Monthly budget"
        className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0B0F17] text-emerald-300 shadow-xs">
            <PiggyBank className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Budget for {monthLabel}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              Set an optional spending limit in INR to track your remaining balance as you log expenses.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenBudgetModal}
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#0B0F17] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 whitespace-nowrap"
        >
          Set Monthly Budget
        </button>
      </section>
    );
  }

  const rawPercent = (monthSpent / budgetAmount) * 100;
  const clampedPercent = Math.min(100, Math.max(0, rawPercent));
  const remaining = budgetAmount - monthSpent;
  const isOver = remaining < 0;
  const isNear = !isOver && rawPercent >= 80;

  const statusConfig = isOver
    ? {
        label: 'Over Budget',
        barColor: 'bg-rose-500',
        badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
        Icon: AlertTriangle,
      }
    : isNear
      ? {
          label: 'Near Limit',
          barColor: 'bg-amber-500',
          badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
          Icon: AlertTriangle,
        }
      : {
          label: 'On Track',
          barColor: 'bg-emerald-500',
          badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
          Icon: CheckCircle2,
        };

  const StatusIcon = statusConfig.Icon;

  return (
    <section
      aria-label="Monthly budget progress"
      className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-slate-900">
            Monthly Budget · {monthLabel}
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${statusConfig.badgeClass}`}
          >
            <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{statusConfig.label}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenBudgetModal}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Budget</span>
          </button>
          <button
            type="button"
            onClick={onClearBudget}
            aria-label="Remove monthly budget"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>
      </div>

      <div className="mt-5">
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all duration-300 ${statusConfig.barColor}`}
            style={{ width: `${clampedPercent}%` }}
            role="progressbar"
            aria-valuenow={Math.round(clampedPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${Math.round(rawPercent)}% used`}
            aria-label={`Monthly budget used: ${Math.round(rawPercent)}%`}
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Spent
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {formatINR(monthSpent)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Budget Limit
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
              {formatINR(budgetAmount)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {isOver ? 'Over Limit' : 'Remaining'}
            </p>
            <p
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                isOver ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {isOver
                ? `${formatINR(Math.abs(remaining))} (${Math.round(rawPercent)}%)`
                : `${formatINR(remaining)} (${Math.round(rawPercent)}% used)`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
