import { resolveCategoryId } from '../constants/categories';
import {
  AccountWithBalance,
  CashFlowSummary,
  Category,
  Expense,
  FinancialAccount,
  FinancialGoal,
  Income,
  LoanItem,
  RecurringItem,
  SpendingAlert,
  UpcomingDueReminder,
} from '../types/expense';
import {
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  getDaysInMonth,
  getPreviousMonthKey,
  getTodayISO,
} from './formatters';

export interface CategorySpikeInsight {
  category: Category;
  currentTotal: number;
  priorAvg: number;
  deltaAmount: number;
  deltaPercent: number;
}

export interface SpendingForecastResult {
  isCurrentMonth: boolean;
  elapsedDays: number;
  remainingDays: number;
  daysInMonth: number;
  monthTotal: number;
  projectedMonthTotal: number;
  safeDailyAllowance: number | null;
  projectedDeltaVsBudget: number | null;
  largestExpense: Expense | null;
  categorySpikes: CategorySpikeInsight[];
  weekendSharePct: number;
  alerts: SpendingAlert[];
}

export interface AnnualMonthBucket {
  monthKey: string;
  label: string;
  shortLabel: string;
  total: number;
  count: number;
  sharePct: number;
  momPercent: number | null;
}

export interface AnnualCategoryRow {
  category: Category;
  total: number;
  count: number;
  share: number;
}

export interface AnnualSummaryResult {
  periodLabel: string;
  monthKeys: string[];
  filteredExpenses: Expense[];
  totalSpent: number;
  transactionCount: number;
  activeMonthsCount: number;
  monthlyAverage: number;
  highestMonth: AnnualMonthBucket | null;
  months: AnnualMonthBucket[];
  categoryBreakdown: AnnualCategoryRow[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildSpendingAlerts(options: {
  monthKey: string;
  monthExpenses: Expense[];
  categories: Category[];
  monthlyBudget: number | null;
  categoryBudgets: Record<string, number>;
}): SpendingAlert[] {
  const { monthKey, monthExpenses, categories, monthlyBudget, categoryBudgets } =
    options;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const monthTotal = round2(monthExpenses.reduce((sum, e) => sum + e.amount, 0));
  const alerts: SpendingAlert[] = [];

  if (monthlyBudget && monthlyBudget > 0) {
    const pct = (monthTotal / monthlyBudget) * 100;
    const displayPct = pct < 100 ? Math.min(99, Math.round(pct)) : Math.round(pct);
    if (pct >= 100) {
      alerts.push({
        id: `alert_monthly_${monthKey}`,
        scope: 'monthly',
        severity: 'danger',
        title: `Monthly budget exceeded (${displayPct}%)`,
        message: `You have spent ${formatINR(monthTotal)} against your ${formatINR(monthlyBudget)} limit for ${formatMonthLabel(monthKey)}.`,
        percentUsed: pct,
        spent: monthTotal,
        limit: monthlyBudget,
      });
    } else if (pct >= 80) {
      alerts.push({
        id: `alert_monthly_${monthKey}`,
        scope: 'monthly',
        severity: 'warning',
        title: `Monthly budget near limit (${displayPct}%)`,
        message: `${formatINR(round2(monthlyBudget - monthTotal))} remaining out of ${formatINR(monthlyBudget)} for ${formatMonthLabel(monthKey)}.`,
        percentUsed: pct,
        spent: monthTotal,
        limit: monthlyBudget,
      });
    }
  }

  const catTotals = new Map<string, number>();
  for (const exp of monthExpenses) {
    const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
    catTotals.set(resolvedId, round2((catTotals.get(resolvedId) ?? 0) + exp.amount));
  }

  for (const [catId, limit] of Object.entries(categoryBudgets)) {
    if (!limit || limit <= 0) continue;
    const spent = catTotals.get(catId) ?? 0;
    const pct = (spent / limit) * 100;
    const displayPct = pct < 100 ? Math.min(99, Math.round(pct)) : Math.round(pct);
    const catName = categoryMap.get(catId)?.name ?? 'Category';

    if (pct >= 100) {
      alerts.push({
        id: `alert_cat_${monthKey}_${catId}`,
        scope: 'category',
        categoryId: catId,
        severity: 'danger',
        title: `${catName} budget exceeded (${displayPct}%)`,
        message: `Spent ${formatINR(spent)} vs ${formatINR(limit)} ${catName} limit.`,
        percentUsed: pct,
        spent,
        limit,
      });
    } else if (pct >= 80) {
      alerts.push({
        id: `alert_cat_${monthKey}_${catId}`,
        scope: 'category',
        categoryId: catId,
        severity: 'warning',
        title: `${catName} budget at ${displayPct}%`,
        message: `${formatINR(round2(limit - spent))} left in your ${catName} budget (${formatINR(limit)}).`,
        percentUsed: pct,
        spent,
        limit,
      });
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'danger' ? -1 : 1;
    }
    return b.percentUsed - a.percentUsed;
  });
}

export function computeSpendingForecast(options: {
  monthKey: string;
  monthExpenses: Expense[];
  allExpenses: Expense[];
  categories: Category[];
  monthlyBudget: number | null;
  categoryBudgets: Record<string, number>;
}): SpendingForecastResult {
  const {
    monthKey,
    monthExpenses,
    allExpenses,
    categories,
    monthlyBudget,
    categoryBudgets,
  } = options;

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const todayISO = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();
  const isCurrentMonth = monthKey === currentMonthKey;
  const isFutureMonth = monthKey > currentMonthKey;
  const daysInMonth = getDaysInMonth(monthKey);
  const elapsedDays = isCurrentMonth
    ? Math.max(1, Number(todayISO.slice(8, 10)))
    : isFutureMonth
      ? 0
      : daysInMonth;
  const remainingDays = isCurrentMonth
    ? Math.max(0, daysInMonth - elapsedDays)
    : isFutureMonth
      ? daysInMonth
      : 0;

  const monthTotal = round2(monthExpenses.reduce((sum, e) => sum + e.amount, 0));
  const projectedMonthTotal = isCurrentMonth
    ? round2((monthTotal / elapsedDays) * daysInMonth)
    : monthTotal;

  const safeDailyAllowance =
    monthlyBudget && monthlyBudget > 0 && remainingDays > 0 && (isCurrentMonth || isFutureMonth)
      ? round2(Math.max(0, (monthlyBudget - monthTotal) / remainingDays))
      : null;

  const projectedDeltaVsBudget =
    monthlyBudget && monthlyBudget > 0
      ? projectedMonthTotal - monthlyBudget
      : null;

  const largestExpense =
    monthExpenses.length > 0
      ? monthExpenses.reduce(
          (max, e) => (e.amount > max.amount ? e : max),
          monthExpenses[0]
        )
      : null;

  let weekendSpend = 0;
  const currentCatTotals = new Map<string, number>();
  for (const exp of monthExpenses) {
    const resolvedId = resolveCategoryId(exp.categoryId, categoryMap);
    currentCatTotals.set(
      resolvedId,
      (currentCatTotals.get(resolvedId) ?? 0) + exp.amount
    );

    if (/^\d{4}-\d{2}-\d{2}$/.test(exp.date)) {
      const [y, m, d] = exp.date.split('-').map(Number);
      const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        weekendSpend += exp.amount;
      }
    }
  }
  const weekendSharePct = monthTotal > 0 ? (weekendSpend / monthTotal) * 100 : 0;

  // Compare against trailing 3 months for category spikes
  const priorMonthKeys: string[] = [];
  let cursor = monthKey;
  for (let i = 0; i < 3; i++) {
    cursor = getPreviousMonthKey(cursor);
    priorMonthKeys.push(cursor);
  }
  const priorKeySet = new Set(priorMonthKeys);
  const priorCatByMonth = new Map<string, Map<string, number>>();
  for (const exp of allExpenses) {
    const mKey = exp.date.slice(0, 7);
    if (!priorKeySet.has(mKey)) continue;
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    if (!priorCatByMonth.has(catId)) {
      priorCatByMonth.set(catId, new Map());
    }
    const mMap = priorCatByMonth.get(catId)!;
    mMap.set(mKey, (mMap.get(mKey) ?? 0) + exp.amount);
  }

  const categorySpikes: CategorySpikeInsight[] = [];
  for (const [catId, currentTotal] of currentCatTotals.entries()) {
    const mMap = priorCatByMonth.get(catId);
    if (!mMap || mMap.size === 0) continue;
    const priorSum = round2(Array.from(mMap.values()).reduce((s, v) => s + v, 0));
    const priorAvg = round2(priorSum / 3);
    if (
      priorAvg > 0 &&
      currentTotal >= priorAvg * 1.2 &&
      currentTotal - priorAvg >= 100
    ) {
      const cat = categoryMap.get(catId) ?? {
        id: catId,
        name: 'Other',
        color: '#475569',
        isDefault: true,
      };
      categorySpikes.push({
        category: cat,
        currentTotal,
        priorAvg,
        deltaAmount: currentTotal - priorAvg,
        deltaPercent: ((currentTotal - priorAvg) / priorAvg) * 100,
      });
    }
  }
  categorySpikes.sort((a, b) => b.deltaPercent - a.deltaPercent);

  const alerts = buildSpendingAlerts({
    monthKey,
    monthExpenses,
    categories,
    monthlyBudget,
    categoryBudgets,
  });

  return {
    isCurrentMonth,
    elapsedDays,
    remainingDays,
    daysInMonth,
    monthTotal,
    projectedMonthTotal,
    safeDailyAllowance,
    projectedDeltaVsBudget,
    largestExpense,
    categorySpikes,
    weekendSharePct,
    alerts,
  };
}

export function computeAnnualSummary(options: {
  mode: 'calendar' | 'fy';
  year: number;
  allExpenses: Expense[];
  categories: Category[];
}): AnnualSummaryResult {
  const { mode, year, allExpenses, categories } = options;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const monthKeys: string[] = [];
  if (mode === 'calendar') {
    for (let m = 1; m <= 12; m++) {
      monthKeys.push(`${year}-${String(m).padStart(2, '0')}`);
    }
  } else {
    // Indian Financial Year: Apr (year) -> Mar (year + 1)
    for (let m = 4; m <= 12; m++) {
      monthKeys.push(`${year}-${String(m).padStart(2, '0')}`);
    }
    for (let m = 1; m <= 3; m++) {
      monthKeys.push(`${year + 1}-${String(m).padStart(2, '0')}`);
    }
  }

  const keySet = new Set(monthKeys);
  const filteredExpenses = allExpenses.filter((e) => keySet.has(e.date.slice(0, 7)));

  const monthMap = new Map<string, { total: number; count: number }>();
  const catMap = new Map<string, { total: number; count: number }>();
  let totalSpent = 0;

  for (const exp of filteredExpenses) {
    totalSpent += exp.amount;
    const mKey = exp.date.slice(0, 7);
    const prevM = monthMap.get(mKey) ?? { total: 0, count: 0 };
    monthMap.set(mKey, { total: prevM.total + exp.amount, count: prevM.count + 1 });

    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const prevC = catMap.get(catId) ?? { total: 0, count: 0 };
    catMap.set(catId, { total: prevC.total + exp.amount, count: prevC.count + 1 });
  }

  const months: AnnualMonthBucket[] = monthKeys.map((mKey, idx) => {
    const entry = monthMap.get(mKey) ?? { total: 0, count: 0 };
    const prevEntry = idx > 0 ? monthMap.get(monthKeys[idx - 1]) : undefined;
    const prevTotal = prevEntry?.total ?? 0;
    const momPercent =
      idx > 0 && prevTotal > 0 ? ((entry.total - prevTotal) / prevTotal) * 100 : null;
    const fullLabel = formatMonthLabel(mKey);
    return {
      monthKey: mKey,
      label: fullLabel,
      shortLabel: fullLabel.slice(0, 3),
      total: entry.total,
      count: entry.count,
      sharePct: totalSpent > 0 ? (entry.total / totalSpent) * 100 : 0,
      momPercent,
    };
  });

  const activeMonthsCount = months.filter((m) => m.total > 0).length;
  const monthlyAverage = activeMonthsCount > 0 ? totalSpent / activeMonthsCount : 0;
  const highestMonth =
    totalSpent > 0
      ? months.reduce((best, m) => (m.total > best.total ? m : best), months[0])
      : null;

  const categoryBreakdown: AnnualCategoryRow[] = Array.from(catMap.entries())
    .map(([catId, stats]) => {
      const category = categoryMap.get(catId) ?? {
        id: catId,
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

  const periodLabel =
    mode === 'calendar'
      ? `Calendar Year ${year}`
      : `FY ${year}-${String(year + 1).slice(2)}`;

  return {
    periodLabel,
    monthKeys,
    filteredExpenses,
    totalSpent,
    transactionCount: filteredExpenses.length,
    activeMonthsCount,
    monthlyAverage,
    highestMonth,
    months,
    categoryBreakdown,
  };
}

export function computeAccountBalances(
  accounts: FinancialAccount[],
  expenses: Expense[],
  incomes: Income[]
): AccountWithBalance[] {
  const expenseByAccount = new Map<string, number>();
  for (const exp of expenses) {
    if (!exp.accountId) continue;
    expenseByAccount.set(
      exp.accountId,
      (expenseByAccount.get(exp.accountId) ?? 0) + exp.amount
    );
  }

  const incomeByAccount = new Map<string, number>();
  for (const inc of incomes) {
    if (!inc.accountId) continue;
    incomeByAccount.set(
      inc.accountId,
      (incomeByAccount.get(inc.accountId) ?? 0) + inc.amount
    );
  }

  return accounts.map((acc) => {
    const linkedExpenseTotal = expenseByAccount.get(acc.id) ?? 0;
    const linkedIncomeTotal = incomeByAccount.get(acc.id) ?? 0;

    if (acc.accountType === 'credit_card') {
      const creditUsed = Math.max(
        0,
        Math.round(
          (acc.openingBalance + linkedExpenseTotal - linkedIncomeTotal) * 100
        ) / 100
      );
      const limit =
        acc.creditLimit !== null && acc.creditLimit > 0 ? acc.creditLimit : null;
      const availableCredit =
        limit !== null ? Math.round((limit - creditUsed) * 100) / 100 : null;
      const utilizationPct =
        limit !== null ? Math.min(999, (creditUsed / limit) * 100) : null;

      return {
        ...acc,
        linkedIncomeTotal: round2(linkedIncomeTotal),
        linkedExpenseTotal: round2(linkedExpenseTotal),
        currentBalance: creditUsed === 0 ? 0 : -creditUsed,
        creditUsed,
        availableCredit,
        utilizationPct,
      };
    }

    const currentBalance =
      Math.round(
        (acc.openingBalance + linkedIncomeTotal - linkedExpenseTotal) * 100
      ) / 100;

    return {
      ...acc,
      linkedIncomeTotal,
      linkedExpenseTotal,
      currentBalance,
      creditUsed: 0,
      availableCredit: null,
      utilizationPct: null,
    };
  });
}

export function computeCashFlowSummary(options: {
  monthKey: string;
  expenses: Expense[];
  incomes: Income[];
}): CashFlowSummary {
  const { monthKey, expenses, incomes } = options;
  const monthIncome = round2(
    incomes
      .filter((i) => i.date.startsWith(monthKey))
      .reduce((sum, i) => sum + i.amount, 0)
  );
  const monthExpense = round2(
    expenses
      .filter((e) => e.date.startsWith(monthKey))
      .reduce((sum, e) => sum + e.amount, 0)
  );
  const netSavings = round2(monthIncome - monthExpense);
  const savingsRatePct =
    monthIncome > 0 ? (netSavings / monthIncome) * 100 : null;

  const allTimeIncome = round2(incomes.reduce((sum, i) => sum + i.amount, 0));
  const allTimeExpense = round2(expenses.reduce((sum, e) => sum + e.amount, 0));

  return {
    monthIncome,
    monthExpense,
    netSavings,
    savingsRatePct,
    allTimeIncome,
    allTimeExpense,
  };
}

export function calculateMonthlyEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  if (annualRatePct <= 0) {
    return Math.round((principal / tenureMonths) * 100) / 100;
  }
  const monthlyRate = annualRatePct / 1200;
  const factor = Math.pow(1 + monthlyRate, tenureMonths);
  const emi = (principal * monthlyRate * factor) / (factor - 1);
  return Math.round(emi * 100) / 100;
}

export function diffCalendarDaysISO(fromISO: string, toISO: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromISO) || !/^\d{4}-\d{2}-\d{2}$/.test(toISO)) {
    return Number.NaN;
  }
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86_400_000);
}

export function estimateMonthlyCommitmentTotal(
  recurringItems: RecurringItem[],
  loans: LoanItem[]
): number {
  let monthlyTotal = 0;
  for (const item of recurringItems) {
    if (!item.isActive || item.kind === 'recurring_income') continue;
    if (item.frequency === 'weekly') {
      monthlyTotal += (item.amount * 52) / 12;
    } else if (item.frequency === 'yearly') {
      monthlyTotal += item.amount / 12;
    } else {
      monthlyTotal += item.amount;
    }
  }
  for (const loan of loans) {
    if (loan.remainingBalance > 0) {
      monthlyTotal += loan.emiAmount;
    }
  }
  return Math.round(monthlyTotal * 100) / 100;
}

export function buildUpcomingReminders(options: {
  recurringItems: RecurringItem[];
  loans: LoanItem[];
  horizonDays?: number;
}): UpcomingDueReminder[] {
  const { recurringItems, loans, horizonDays = 7 } = options;
  const todayISO = getTodayISO();
  const reminders: UpcomingDueReminder[] = [];

  for (const item of recurringItems) {
    if (!item.isActive || item.kind === 'recurring_income') continue;
    const daysUntilDue = diffCalendarDaysISO(todayISO, item.nextDueDate);
    if (daysUntilDue <= horizonDays) {
      reminders.push({
        id: `rem_rec_${item.id}`,
        sourceType: 'recurring',
        kindLabel: item.kind === 'bill' ? 'Bill Reminder' : 'Recurring Expense',
        title: item.title,
        amount: item.amount,
        dueDate: item.nextDueDate,
        daysUntilDue,
        accountId: item.accountId,
        recurringItem: item,
      });
    }
  }

  for (const loan of loans) {
    if (loan.remainingBalance <= 0 || !loan.nextDueDate) continue;
    const daysUntilDue = diffCalendarDaysISO(todayISO, loan.nextDueDate);
    if (daysUntilDue <= horizonDays) {
      reminders.push({
        id: `rem_loan_${loan.id}`,
        sourceType: 'loan',
        kindLabel: 'Loan EMI',
        title: loan.title,
        amount: loan.emiAmount,
        dueDate: loan.nextDueDate,
        daysUntilDue,
        accountId: loan.accountId,
        loanItem: loan,
      });
    }
  }

  return reminders.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

export function summarizeGoals(goals: FinancialGoal[]): {
  totalSaved: number;
  totalTarget: number;
  overallPct: number;
  completedCount: number;
} {
  let totalSaved = 0;
  let totalTarget = 0;
  let completedCount = 0;
  for (const g of goals) {
    totalSaved += g.currentAmount;
    totalTarget += g.targetAmount;
    if (g.currentAmount >= g.targetAmount && g.targetAmount > 0) {
      completedCount += 1;
    }
  }
  const overallPct =
    totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
  return {
    totalSaved: Math.round(totalSaved * 100) / 100,
    totalTarget: Math.round(totalTarget * 100) / 100,
    overallPct,
    completedCount,
  };
}
