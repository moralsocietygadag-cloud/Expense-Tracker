import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { resolveCategoryId } from '../constants/categories';
import { DatePicker } from './DatePicker';
import {
  Category,
  Expense,
  FinancialAccount,
  SortDirection,
  SortField,
} from '../types/expense';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  getTodayISO,
} from '../utils/formatters';

interface ExpensesTableViewProps {
  expenses: Expense[];
  categories: Category[];
  accounts?: FinancialAccount[];
  availableMonths: string[];
  defaultMonthFilter: string;
  selectedCategoryFilter?: string;
  onCategoryFilterChange?: (categoryId: string) => void;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onDuplicateExpense?: (expense: Expense) => void;
  onDeleteExpense: (expense: Expense) => void;
  onExportFilteredCSV: (filtered: Expense[]) => void;
  onPrintSummary: () => void;
}

type SortOptionValue =
  | 'date-desc'
  | 'date-asc'
  | 'amount-desc'
  | 'amount-asc'
  | 'name-asc'
  | 'name-desc';

export function ExpensesTableView({
  expenses,
  categories,
  accounts = [],
  availableMonths,
  defaultMonthFilter,
  selectedCategoryFilter,
  onCategoryFilterChange,
  onAddExpense,
  onEditExpense,
  onDuplicateExpense,
  onDeleteExpense,
  onExportFilteredCSV,
  onPrintSummary,
}: ExpensesTableViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [internalCategoryFilter, setInternalCategoryFilter] =
    useState<string>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>(defaultMonthFilter);

  useEffect(() => {
    setMonthFilter(defaultMonthFilter);
  }, [defaultMonthFilter]);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [minAmount, setMinAmount] = useState<string>('');
  const [maxAmount, setMaxAmount] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [pageSize, setPageSize] = useState<25 | 50 | 'all'>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const categoryFilter = selectedCategoryFilter ?? internalCategoryFilter;

  function setCategoryFilter(nextCategoryId: string) {
    if (onCategoryFilterChange) {
      onCategoryFilterChange(nextCategoryId);
    } else {
      setInternalCategoryFilter(nextCategoryId);
    }
  }

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const parsedMinAmount = useMemo(() => {
    if (minAmount.trim() === '') return null;
    const val = Number(minAmount);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [minAmount]);

  const parsedMaxAmount = useMemo(() => {
    if (maxAmount.trim() === '') return null;
    const val = Number(maxAmount);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [maxAmount]);

  const categoryStats = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const map = new Map<string, { total: number; count: number }>();
    for (const exp of expenses) {
      if (monthFilter !== 'all' && !exp.date.startsWith(monthFilter)) {
        continue;
      }
      if (accountFilter !== 'all') {
        if (accountFilter === 'unlinked' && exp.accountId) continue;
        if (accountFilter !== 'unlinked' && exp.accountId !== accountFilter) {
          continue;
        }
      }
      if (dateFrom && exp.date < dateFrom) {
        continue;
      }
      if (dateTo && exp.date > dateTo) {
        continue;
      }
      if (parsedMinAmount !== null && exp.amount < parsedMinAmount) {
        continue;
      }
      if (parsedMaxAmount !== null && exp.amount > parsedMaxAmount) {
        continue;
      }
      const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
      if (query) {
        const catName = categoryMap.get(resolvedId)?.name.toLowerCase() ?? '';
        const accName = exp.accountId
          ? accountMap.get(exp.accountId)?.name.toLowerCase() ?? ''
          : '';
        if (
          !exp.name.toLowerCase().includes(query) &&
          !catName.includes(query) &&
          !accName.includes(query)
        ) {
          continue;
        }
      }
      const prev = map.get(resolvedId) ?? { total: 0, count: 0 };
      map.set(resolvedId, {
        total: Math.round((prev.total + exp.amount) * 100) / 100,
        count: prev.count + 1,
      });
    }
    return map;
  }, [
    expenses,
    monthFilter,
    accountFilter,
    searchQuery,
    dateFrom,
    dateTo,
    parsedMinAmount,
    parsedMaxAmount,
    categoryMap,
    accountMap,
  ]);

  const filteredExpenses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return expenses
      .filter((exp) => {
        if (monthFilter !== 'all' && !exp.date.startsWith(monthFilter)) {
          return false;
        }
        if (dateFrom && exp.date < dateFrom) {
          return false;
        }
        if (dateTo && exp.date > dateTo) {
          return false;
        }
        if (parsedMinAmount !== null && exp.amount < parsedMinAmount) {
          return false;
        }
        if (parsedMaxAmount !== null && exp.amount > parsedMaxAmount) {
          return false;
        }
        const resolvedCatId = resolveCategoryId(exp.categoryId, categoryMap);
        if (categoryFilter !== 'all' && resolvedCatId !== categoryFilter) {
          return false;
        }
        if (accountFilter !== 'all') {
          if (accountFilter === 'unlinked' && exp.accountId) return false;
          if (accountFilter !== 'unlinked' && exp.accountId !== accountFilter) {
            return false;
          }
        }
        if (query) {
          return exp.name.toLowerCase().includes(query);
        }
        return true;
      })
      .sort((a, b) => {
        let comparison = 0;
        if (sortField === 'date') {
          comparison = a.date.localeCompare(b.date);
          if (comparison === 0) {
            comparison = a.createdAt.localeCompare(b.createdAt);
          }
        } else if (sortField === 'amount') {
          comparison = a.amount - b.amount;
        } else {
          comparison = a.name.localeCompare(b.name);
        }
        return sortDirection === 'asc' ? comparison : -comparison;
      });
  }, [
    expenses,
    monthFilter,
    dateFrom,
    dateTo,
    parsedMinAmount,
    parsedMaxAmount,
    categoryFilter,
    accountFilter,
    searchQuery,
    sortField,
    sortDirection,
    categoryMap,
  ]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchQuery,
    categoryFilter,
    accountFilter,
    monthFilter,
    dateFrom,
    dateTo,
    minAmount,
    maxAmount,
    sortField,
    sortDirection,
    pageSize,
  ]);

  const totalPages =
    pageSize === 'all'
      ? 1
      : Math.max(1, Math.ceil(filteredExpenses.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex =
    pageSize === 'all' ? 0 : (safePage - 1) * pageSize;
  const paginatedExpenses =
    pageSize === 'all'
      ? filteredExpenses
      : filteredExpenses.slice(pageStartIndex, pageStartIndex + pageSize);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    accountFilter !== 'all' ||
    monthFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    minAmount.trim() !== '' ||
    maxAmount.trim() !== '';

  const activeCategoryName =
    categoryFilter === 'all'
      ? null
      : categoryMap.get(categoryFilter)?.name ?? null;

  const sortSelectValue: SortOptionValue = `${sortField}-${sortDirection}`;

  function handleSortSelect(value: SortOptionValue) {
    const [nextField, nextDirection] = value.split('-') as [
      SortField,
      SortDirection,
    ];
    setSortField(nextField);
    setSortDirection(nextDirection);
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' ? 'asc' : 'desc');
    }
  }

  function handleMonthChange(nextMonth: string) {
    setMonthFilter(nextMonth);
    if (nextMonth !== 'all') {
      setDateFrom('');
      setDateTo('');
    }
  }

  function handleDateFromChange(nextDate: string) {
    setDateFrom(nextDate);
    if (nextDate) {
      setMonthFilter('all');
    }
  }

  function handleDateToChange(nextDate: string) {
    setDateTo(nextDate);
    if (nextDate) {
      setMonthFilter('all');
    }
  }

  function handleFilterToday() {
    const today = getTodayISO();
    setMonthFilter('all');
    setDateFrom(today);
    setDateTo(today);
  }

  function handleClearDates() {
    setDateFrom('');
    setDateTo('');
  }

  function handleResetFilters() {
    setSearchQuery('');
    setCategoryFilter('all');
    setAccountFilter('all');
    setMonthFilter('all');
    setDateFrom('');
    setDateTo('');
    setMinAmount('');
    setMaxAmount('');
  }

  function renderSortIcon(field: SortField) {
    if (sortField !== field) {
      return (
        <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
      );
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
    );
  }

  const hasInvalidDateRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const hasInvalidAmountRange =
    parsedMinAmount !== null &&
    parsedMaxAmount !== null &&
    parsedMinAmount > parsedMaxAmount;

  return (
    <div className="space-y-5">
      <section
        aria-label="Search, filter, and sort expenses"
        className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 print:hidden"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label
              htmlFor="expense-search-input"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Search by Name
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="expense-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expense name..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="expense-category-filter"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Category
            </label>
            <select
              id="expense-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="expense-month-filter"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Month
            </label>
            <select
              id="expense-month-filter"
              value={monthFilter}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="all">All Months</option>
              {availableMonths.map((month) => (
                <option key={month} value={month}>
                  {formatMonthLabel(month)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="expense-sort-select"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Sort By
            </label>
            <select
              id="expense-sort-select"
              value={sortSelectValue}
              onChange={(e) =>
                handleSortSelect(e.target.value as SortOptionValue)
              }
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="date-desc">Newest to Oldest</option>
              <option value="date-asc">Oldest to Newest</option>
              <option value="amount-desc">Amount: Highest to Lowest</option>
              <option value="amount-asc">Amount: Lowest to Highest</option>
              <option value="name-asc">Name: A to Z</option>
              <option value="name-desc">Name: Z to A</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="filter-date-from"
                className="text-xs font-medium text-slate-600"
              >
                From Date
              </label>
              <button
                type="button"
                onClick={handleFilterToday}
                className="text-[11px] font-medium text-teal-800 hover:text-teal-900"
              >
                Today Only
              </button>
            </div>
            <DatePicker
              id="filter-date-from"
              value={dateFrom}
              max={dateTo || undefined}
              allowClear
              placeholder="From date"
              onChange={(next) => handleDateFromChange(next)}
              ariaLabel="From Date"
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/15"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="filter-date-to"
                className="text-xs font-medium text-slate-600"
              >
                To Date
              </label>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={handleClearDates}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear Dates
                </button>
              )}
            </div>
            <DatePicker
              id="filter-date-to"
              value={dateTo}
              min={dateFrom || undefined}
              allowClear
              placeholder="To date"
              onChange={(next) => handleDateToChange(next)}
              ariaLabel="To Date"
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus-visible:border-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/15"
            />
          </div>

          <div>
            <label
              htmlFor="filter-amount-min"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Min Amount (INR)
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="filter-amount-min"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder="Min ₹"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="filter-amount-max"
                className="text-xs font-medium text-slate-600"
              >
                Max Amount (INR)
              </label>
              {(minAmount || maxAmount) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinAmount('');
                    setMaxAmount('');
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  Clear Amount
                </button>
              )}
            </div>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500"
              >
                ₹
              </span>
              <input
                id="filter-amount-max"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                placeholder="Max ₹"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-3 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>
          </div>
        </div>

        {accounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <label
              htmlFor="expense-account-filter"
              className="text-xs font-medium text-slate-600"
            >
              Account / Card
            </label>
            <select
              id="expense-account-filter"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              <option value="all">All Accounts &amp; Cards</option>
              <option value="unlinked">Not linked to an account</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {(hasInvalidDateRange || hasInvalidAmountRange) && (
          <p role="alert" className="text-xs font-medium text-amber-700">
            {hasInvalidDateRange
              ? 'Note: "From Date" is later than "To Date", so no expenses can match.'
              : 'Note: "Min Amount" is greater than "Max Amount", so no expenses can match.'}
          </p>
        )}

        <div className="border-t border-slate-100 pt-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Quick category filter"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              aria-pressed={categoryFilter === 'all'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === 'all'
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>All</span>
            </button>

            {categories.map((cat) => {
              const isSelected = categoryFilter === cat.id;
              const stats = categoryStats.get(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setCategoryFilter(isSelected ? 'all' : cat.id)
                  }
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-[2px]"
                    style={{
                      backgroundColor: isSelected ? '#ffffff' : cat.color,
                    }}
                    aria-hidden="true"
                  />
                  <span>{cat.name}</span>
                  {stats && stats.total > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isSelected ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {formatINR(stats.total)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Showing{' '}
              <strong className="font-mono font-semibold text-slate-900 tabular-nums">
                {filteredExpenses.length}
              </strong>{' '}
              {filteredExpenses.length === 1 ? 'expense' : 'expenses'}
              {activeCategoryName ? ` in ${activeCategoryName}` : ''}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Filtered Total:{' '}
              <strong className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(filteredTotal)}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2 py-1 font-medium text-teal-800 hover:text-teal-900 whitespace-nowrap"
              >
                Reset All Filters
              </button>
            )}

            <button
              type="button"
              onClick={() => onExportFilteredCSV(filteredExpenses)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Download CSV</span>
            </button>

            <button
              type="button"
              onClick={onPrintSummary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </section>

      <section
        aria-label="Expenses table"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        {expenses.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              Your expense table is empty
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              Once you add an expense, it will appear here with options to search, filter by category, sort, edit, or delete.
            </p>
            <button
              type="button"
              onClick={onAddExpense}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Your First Expense</span>
            </button>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              No matching expenses found
            </h2>
            <p className="mt-1 max-w-sm text-sm text-slate-600">
              Try clearing your search or switching category/month filters to see your saved entries.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('date')}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Date</span>
                        {renderSortIcon('date')}
                      </button>
                    </th>
                    <th className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort('name')}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Expense Name</span>
                        {renderSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('amount')}
                        className="inline-flex items-center justify-end gap-1.5 hover:text-slate-900 whitespace-nowrap"
                      >
                        <span>Amount (INR)</span>
                        {renderSortIcon('amount')}
                      </button>
                    </th>
                    <th className="px-5 py-3 text-right print:hidden">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {paginatedExpenses.map((expense) => {
                    const resolvedCatId = resolveCategoryId(
                      expense.categoryId,
                      categoryMap
                    );
                    const cat = categoryMap.get(resolvedCatId);
                    return (
                      <tr
                        key={expense.id}
                        className="transition-colors hover:bg-slate-50"
                      >
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-600 tabular-nums">
                          {formatDisplayDate(expense.date)}
                        </td>
                        <td className="max-w-xs px-5 py-3 font-medium text-slate-900">
                          <div className="truncate">{expense.name}</div>
                          {expense.accountId && accountMap.get(expense.accountId) && (
                            <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {accountMap.get(expense.accountId)!.name}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-slate-700">
                          <button
                            type="button"
                            onClick={() => setCategoryFilter(resolvedCatId)}
                            title={`Filter by ${cat?.name ?? 'Other'}`}
                            className="inline-flex items-center gap-2 rounded px-1.5 py-0.5 text-left transition-colors hover:bg-slate-100"
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                              style={{
                                backgroundColor: cat?.color ?? '#475569',
                              }}
                              aria-hidden="true"
                            />
                            <span>{cat?.name ?? 'Other'}</span>
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(expense.amount)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right print:hidden">
                          <div className="inline-flex items-center justify-end gap-1">
                            {onDuplicateExpense && (
                              <button
                                type="button"
                                onClick={() => onDuplicateExpense(expense)}
                                title="Log again"
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-50"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Log Again</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onEditExpense(expense)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense(expense)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 md:hidden">
              {paginatedExpenses.map((expense) => {
                const resolvedCatId = resolveCategoryId(
                  expense.categoryId,
                  categoryMap
                );
                const cat = categoryMap.get(resolvedCatId);
                return (
                  <div key={expense.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {expense.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <button
                            type="button"
                            onClick={() => setCategoryFilter(resolvedCatId)}
                            className="inline-flex items-center gap-1.5 hover:text-slate-900"
                          >
                            <span
                              className="h-2 w-2 rounded-[2px]"
                              style={{
                                backgroundColor: cat?.color ?? '#475569',
                              }}
                              aria-hidden="true"
                            />
                            <span>{cat?.name ?? 'Other'}</span>
                          </button>
                          {expense.accountId && accountMap.get(expense.accountId) && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {accountMap.get(expense.accountId)!.name}
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDisplayDate(expense.date)}
                          </span>
                        </div>
                      </div>

                      <span className="shrink-0 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatINR(expense.amount)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1 print:hidden">
                      {onDuplicateExpense && (
                        <button
                          type="button"
                          onClick={() => onDuplicateExpense(expense)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Log Again</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditExpense(expense)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(expense)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-600 print:hidden">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <select
                  aria-label="Rows per page"
                  value={String(pageSize)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPageSize(val === 'all' ? 'all' : (Number(val) as 25 | 50));
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-teal-700 focus:outline-none"
                >
                  <option value="25">25</option>
                  <option value="50">50</option>
                  <option value="all">All</option>
                </select>
                <span className="font-mono text-slate-500 tabular-nums">
                  {pageSize === 'all'
                    ? `${filteredExpenses.length} of ${filteredExpenses.length}`
                    : `${pageStartIndex + 1}–${Math.min(
                        pageStartIndex + pageSize,
                        filteredExpenses.length
                      )} of ${filteredExpenses.length}`}
                </span>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <span className="px-2 font-mono text-xs font-medium text-slate-700 tabular-nums">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    disabled={safePage >= totalPages}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
