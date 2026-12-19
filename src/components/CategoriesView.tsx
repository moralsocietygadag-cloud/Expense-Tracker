import { FormEvent, useMemo, useState } from 'react';
import { ArrowRight, PiggyBank, Plus, Trash2 } from 'lucide-react';
import {
  CATEGORY_COLOR_OPTIONS,
  resolveCategoryId,
} from '../constants/categories';
import { Category, Expense } from '../types/expense';
import { formatINR, formatMonthLabel } from '../utils/formatters';

interface CategoriesViewProps {
  categories: Category[];
  expenses: Expense[];
  monthKey?: string;
  monthExpenses?: Expense[];
  categoryBudgets?: Record<string, number>;
  onAddCategory: (
    name: string,
    color: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onDeleteCategory: (categoryId: string) => void;
  onFilterByCategory: (categoryId: string) => void;
  onOpenCategoryBudget?: (categoryId: string) => void;
}

export function CategoriesView({
  categories,
  expenses,
  monthKey,
  monthExpenses = [],
  categoryBudgets = {},
  onAddCategory,
  onDeleteCategory,
  onFilterByCategory,
  onOpenCategoryBudget,
}: CategoriesViewProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_OPTIONS[3].value);
  const [error, setError] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const { statsByCategory, grandTotal } = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    let sum = 0;
    for (const exp of expenses) {
      const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
      const prev = map.get(resolvedId) ?? { count: 0, total: 0 };
      map.set(resolvedId, {
        count: prev.count + 1,
        total: prev.total + exp.amount,
      });
      sum += exp.amount;
    }
    return { statsByCategory: map, grandTotal: sum };
  }, [expenses, categoryMap]);

  const monthStatsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of monthExpenses) {
      const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
      map.set(resolvedId, (map.get(resolvedId) ?? 0) + exp.amount);
    }
    return map;
  }, [monthExpenses, categoryMap]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isAdding) return;
    setIsAdding(true);
    try {
      const res = await onAddCategory(name, color);
      if (!res.ok) {
        setError(res.error ?? 'Could not add category.');
        return;
      }
      setName('');
      setError('');
    } finally {
      setIsAdding(false);
    }
  }

  const standardCategories = categories.filter((c) => c.isDefault);
  const customCategories = categories.filter((c) => !c.isDefault);
  const activeCategoriesCount = Array.from(statsByCategory.values()).filter(
    (s) => s.total > 0
  ).length;

  return (
    <div className="space-y-6">
      <section
        aria-label="Category totals overview"
        className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Total Across All Categories
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatINR(grandTotal)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Available Categories
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {categories.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Categories With Spending
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeCategoriesCount}
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Total Spent by Category ({standardCategories.length} Standard)
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            View total Indian Rupees (₹) spent in every category or click Filter to inspect its expenses
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {standardCategories.map((cat) => {
            const stats = statsByCategory.get(cat.id) ?? { count: 0, total: 0 };
            const share = grandTotal > 0 ? (stats.total / grandTotal) * 100 : 0;
            const catBudget = categoryBudgets[cat.id];
            const monthSpent = monthStatsByCategory.get(cat.id) ?? 0;
            const budgetPct = catBudget ? (monthSpent / catBudget) * 100 : 0;
            return (
              <div
                key={cat.id}
                className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="h-3 w-3 shrink-0 rounded-[2px]"
                    style={{ backgroundColor: cat.color }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start sm:gap-3">
                      <span className="truncate text-sm font-medium text-slate-900">
                        {cat.name}
                      </span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {stats.count}{' '}
                        {stats.count === 1 ? 'expense' : 'expenses'}
                      </span>
                      {catBudget && monthKey && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                            budgetPct >= 100
                              ? 'bg-red-50 text-red-700'
                              : budgetPct >= 80
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {formatMonthLabel(monthKey).split(' ')[0]}: {formatINR(monthSpent)} / {formatINR(catBudget)} ({Math.round(budgetPct)}%)
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <div className="h-1.5 max-w-[200px] flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${stats.total > 0 ? Math.max(3, share) : 0}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {share.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                  <span className="mr-2 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {formatINR(stats.total)}
                  </span>
                  {onOpenCategoryBudget && (
                    <button
                      type="button"
                      onClick={() => onOpenCategoryBudget(cat.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100/70 whitespace-nowrap"
                    >
                      <PiggyBank className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{catBudget ? 'Edit Limit' : 'Set Budget'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onFilterByCategory(cat.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Filter</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Add Custom Category
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Create your own spending categories in addition to the {standardCategories.length} standard ones.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label
                htmlFor="new-category-name"
                className="block text-xs font-medium text-slate-700"
              >
                Category Name
              </label>
              <input
                id="new-category-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Internet, Subscriptions, Gifts"
                maxLength={40}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div className="sm:col-span-6">
              <span className="block text-xs font-medium text-slate-700">
                Color Marker
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 pt-1">
                {CATEGORY_COLOR_OPTIONS.map((opt) => {
                  const isSelected = color === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setColor(opt.value)}
                      aria-label={`Select ${opt.label} color`}
                      aria-pressed={isSelected}
                      className={`h-7 w-7 rounded-md transition-transform ${
                        isSelected
                          ? 'scale-110 ring-2 ring-slate-900 ring-offset-2'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: opt.value }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div>
            <button
              type="submit"
              disabled={isAdding}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{isAdding ? 'Adding...' : 'Add Category'}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Custom Categories ({customCategories.length})
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Categories you created. Removing a custom category safely moves its expenses to Other.
          </p>
        </div>

        {customCategories.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            No custom categories created yet. Use the form above to add one anytime.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {customCategories.map((cat) => {
              const stats = statsByCategory.get(cat.id) ?? {
                count: 0,
                total: 0,
              };
              const catBudget = categoryBudgets[cat.id];
              const monthSpent = monthStatsByCategory.get(cat.id) ?? 0;
              const budgetPct = catBudget ? (monthSpent / catBudget) * 100 : 0;
              return (
                <div
                  key={cat.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3 w-3 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-slate-900">
                          {cat.name}
                        </p>
                        {catBudget && monthKey && (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                              budgetPct >= 100
                                ? 'bg-red-50 text-red-700'
                                : budgetPct >= 80
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {formatMonthLabel(monthKey).split(' ')[0]}: {formatINR(monthSpent)} / {formatINR(catBudget)}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {stats.count} {stats.count === 1 ? 'expense' : 'expenses'} ·{' '}
                        {formatINR(stats.total)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenCategoryBudget && (
                      <button
                        type="button"
                        onClick={() => onOpenCategoryBudget(cat.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100/70 whitespace-nowrap"
                      >
                        <PiggyBank className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{catBudget ? 'Edit Limit' : 'Set Budget'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onFilterByCategory(cat.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                    >
                      <span>Filter</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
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
