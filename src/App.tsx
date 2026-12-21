import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  FileText,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  TableProperties,
  Tags,
  Target,
  User as UserIcon,
} from 'lucide-react';
import { AssistantDrawer } from './components/AssistantDrawer';
import { AuthMode, AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import {
  AccountFormModal,
  BalanceModal,
  BudgetModal,
  ConfirmActionModal,
  DeleteConfirmModal,
  ExpenseDraft,
  ExpenseFormModal,
  GoalContributeModal,
  GoalFormModal,
  IncomeFormModal,
  LoanFormModal,
  RecurringFormModal,
} from './components/Modals';

const AccountsIncomeView = lazy(() =>
  import('./components/AccountsIncomeView').then((m) => ({
    default: m.AccountsIncomeView,
  }))
);
const CategoriesView = lazy(() =>
  import('./components/CategoriesView').then((m) => ({
    default: m.CategoriesView,
  }))
);
const ExpensesTableView = lazy(() =>
  import('./components/ExpensesTableView').then((m) => ({
    default: m.ExpensesTableView,
  }))
);
const MonthlySummaryView = lazy(() =>
  import('./components/MonthlySummaryView').then((m) => ({
    default: m.MonthlySummaryView,
  }))
);
const PlanningView = lazy(() =>
  import('./components/PlanningView').then((m) => ({
    default: m.PlanningView,
  }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({
    default: m.ReportsView,
  }))
);
import { DEFAULT_CATEGORIES, LEGACY_CATEGORY_ID_MAP } from './constants/categories';
import {
  createAccountInDb,
  deleteAccountFromDb,
  fetchAccountsFromDb,
  updateAccountInDb,
} from './services/accountApi';
import { getSessionUser, logoutSession } from './services/authApi';
import {
  deleteBudgetFromDb,
  fetchBudgetsFromDb,
  MONTHLY_BUDGET_CATEGORY_KEY,
  upsertBudgetInDb,
} from './services/budgetApi';
import {
  createExpenseInDb,
  deleteExpenseFromDb,
  fetchExpensesFromDb,
  reassignExpenseCategoryInDb,
  UnauthorizedError,
  updateExpenseInDb,
} from './services/expenseApi';
import {
  createIncomeInDb,
  deleteIncomeFromDb,
  fetchIncomesFromDb,
  updateIncomeInDb,
} from './services/incomeApi';
import {
  contributeGoalInDb,
  createGoalInDb,
  createLoanInDb,
  createRecurringInDb,
  deleteGoalFromDb,
  deleteLoanFromDb,
  deleteRecurringFromDb,
  fetchGoalsFromDb,
  fetchLoansFromDb,
  fetchRecurringFromDb,
  payLoanEmiInDb,
  processRecurringInDb,
  updateGoalInDb,
  updateLoanInDb,
  updateRecurringInDb,
} from './services/planningApi';
import {
  deleteCustomCategoryFromDb,
  fetchAvailableBalanceFromDb,
  fetchCustomCategoriesFromDb,
  saveAvailableBalanceInDb,
  upsertCustomCategoryInDb,
} from './services/preferencesApi';
import {
  AccountType,
  AppTab,
  AuthUser,
  BudgetRecord,
  Category,
  CategoryBudgetMap,
  Expense,
  FinancialAccount,
  FinancialGoal,
  Income,
  LoanItem,
  MonthlyBudgetMap,
  RecurringFrequency,
  RecurringItem,
  RecurringKind,
  ToastItem,
} from './types/expense';
import {
  buildSpendingAlerts,
  buildUpcomingReminders,
  computeAccountBalances,
  computeCashFlowSummary,
} from './utils/analytics';
import {
  downloadDateRangeReportCSV,
  downloadExpensesCSV,
  downloadFinancialExcelReport,
  downloadFinancialPdfReport,
  downloadMonthlyReportCSV,
  downloadYearlyReportCSV,
} from './utils/exportExpenses';
import {
  formatDisplayDate,
  formatINR,
  formatMonthLabel,
  formatShortMonthLabel,
  generateId,
  getCurrentMonthKey,
  getTodayISO,
} from './utils/formatters';
import {
  clearCachedUserPreferences,
  hasMigratedToDb,
  loadBalance,
  loadBudgets,
  loadCategories,
  markMigratedToDb,
  saveBalance,
  saveBudgets,
  saveCategories,
} from './utils/storage';

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  shortLabel: string;
  Icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', Icon: LayoutDashboard },
  { id: 'expenses', label: 'All Expenses', shortLabel: 'Expenses', Icon: TableProperties },
  { id: 'accounts', label: 'Accounts & Income', shortLabel: 'Accounts', Icon: Landmark },
  { id: 'planning', label: 'Planning & Goals', shortLabel: 'Planning', Icon: Target },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', Icon: FileText },
  { id: 'summary', label: 'Monthly Summary', shortLabel: 'Summary', Icon: CalendarRange },
  { id: 'categories', label: 'Categories', shortLabel: 'Categories', Icon: Tags },
];

interface RecoveryState {
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
}

function normalizeExpenseCategory(
  expense: Expense,
  categoryList: Category[]
): Expense {
  const raw = expense.categoryId.trim();
  const byId = categoryList.find(
    (c) => c.id.toLowerCase() === raw.toLowerCase()
  );
  if (byId) {
    return { ...expense, categoryId: byId.id };
  }
  const byName = categoryList.find(
    (c) => c.name.toLowerCase() === raw.toLowerCase()
  );
  if (byName) {
    return { ...expense, categoryId: byName.id };
  }
  const legacyId = LEGACY_CATEGORY_ID_MAP[raw.toLowerCase()];
  if (legacyId && categoryList.some((c) => c.id === legacyId)) {
    return { ...expense, categoryId: legacyId };
  }
  return { ...expense, categoryId: 'other' };
}

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [initialAuthMode, setInitialAuthMode] = useState<AuthMode>('login');
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [recoveryTokens, setRecoveryTokens] = useState<RecoveryState | null>(
    null
  );

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([]);
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [loans, setLoans] = useState<LoanItem[]>([]);
  const [isLoadingExpenses, setIsLoadingExpenses] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [budgets, setBudgets] = useState<MonthlyBudgetMap>({});
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudgetMap>({});
  const [availableBalance, setAvailableBalance] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthKey()
  );
  const [expensesCategoryFilter, setExpensesCategoryFilter] =
    useState<string>('all');

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<FinancialAccount | null>(null);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [deletingIncome, setDeletingIncome] = useState<Income | null>(null);
  const [isRecurringModalOpen, setIsRecurringModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState<RecurringItem | null>(null);
  const [deletingRecurring, setDeletingRecurring] = useState<RecurringItem | null>(null);
  const [isGoalModalOpen, setIsGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [contributingGoal, setContributingGoal] = useState<FinancialGoal | null>(null);
  const [deletingGoal, setDeletingGoal] = useState<FinancialGoal | null>(null);
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanItem | null>(null);
  const [deletingLoan, setDeletingLoan] = useState<LoanItem | null>(null);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [budgetTargetCategoryId, setBudgetTargetCategoryId] = useState<string | null>(null);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const sessionEpochRef = useRef(0);
  const toastTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId);
      }
      timers.length = 0;
    };
  }, []);

  function pushToast(message: string, tone: ToastItem['tone'] = 'success') {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    const timerId = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      toastTimersRef.current = toastTimersRef.current.filter((t) => t !== timerId);
    }, 3200);
    toastTimersRef.current.push(timerId);
  }

  const resetClientSessionState = useCallback((notice: string | null) => {
    sessionEpochRef.current += 1;
    setAuthUser(null);
    setExpenses([]);
    setAccounts([]);
    setIncomes([]);
    setRecurringItems([]);
    setGoals([]);
    setLoans([]);
    setCategories(DEFAULT_CATEGORIES);
    setBudgets({});
    setCategoryBudgets({});
    setAvailableBalance(null);
    setDbError(null);
    setIsExpenseModalOpen(false);
    setEditingExpense(null);
    setExpenseDraft(null);
    setDeletingExpense(null);
    setIsAccountModalOpen(false);
    setEditingAccount(null);
    setDeletingAccount(null);
    setIsIncomeModalOpen(false);
    setEditingIncome(null);
    setDeletingIncome(null);
    setIsRecurringModalOpen(false);
    setEditingRecurring(null);
    setDeletingRecurring(null);
    setIsGoalModalOpen(false);
    setEditingGoal(null);
    setContributingGoal(null);
    setDeletingGoal(null);
    setIsLoanModalOpen(false);
    setEditingLoan(null);
    setDeletingLoan(null);
    setIsBudgetModalOpen(false);
    setBudgetTargetCategoryId(null);
    setIsBalanceModalOpen(false);
    setIsAssistantOpen(false);
    setAuthNotice(notice);
  }, []);

  const handleSessionExpired = useCallback(() => {
    resetClientSessionState('Your session expired. Please sign in again.');
  }, [resetClientSessionState]);

  const loadFinanceDataFromDatabase = useCallback(async (epoch: number) => {
    const results = await Promise.allSettled([
      fetchAccountsFromDb(),
      fetchIncomesFromDb(),
      fetchRecurringFromDb(),
      fetchGoalsFromDb(),
      fetchLoansFromDb(),
    ]);
    if (sessionEpochRef.current !== epoch) return;

    const firstUnauthorized = results.find(
      (r) => r.status === 'rejected' && r.reason instanceof UnauthorizedError
    );
    if (firstUnauthorized) {
      handleSessionExpired();
      return;
    }

    const [accRes, incRes, recRes, goalRes, loanRes] = results;
    if (accRes.status === 'fulfilled') setAccounts(accRes.value);
    if (incRes.status === 'fulfilled') setIncomes(incRes.value);
    if (recRes.status === 'fulfilled') setRecurringItems(recRes.value);
    if (goalRes.status === 'fulfilled') setGoals(goalRes.value);
    if (loanRes.status === 'fulfilled') setLoans(loanRes.value);

    const firstFailure = results.find((r) => r.status === 'rejected');
    if (firstFailure && firstFailure.status === 'rejected') {
      const msg =
        firstFailure.reason instanceof Error
          ? firstFailure.reason.message
          : 'Some account or planning records could not be loaded.';
      setDbError((prev) => prev ?? msg);
    }
  }, [handleSessionExpired]);

  const loadBudgetsFromDatabase = useCallback(
    async (
      localMonthlyFallback: MonthlyBudgetMap,
      shouldMigrate: boolean,
      epoch: number
    ) => {
      try {
        const rows: BudgetRecord[] = await fetchBudgetsFromDb();
        if (sessionEpochRef.current !== epoch) return;

        const monthlyMap: MonthlyBudgetMap = {};
        const catMap: CategoryBudgetMap = {};

        for (const row of rows) {
          if (row.categoryId === MONTHLY_BUDGET_CATEGORY_KEY) {
            monthlyMap[row.monthKey] = row.amount;
          } else {
            if (!catMap[row.monthKey]) {
              catMap[row.monthKey] = {};
            }
            catMap[row.monthKey][row.categoryId] = row.amount;
          }
        }

        // Only run one-time localStorage migration before the user has been marked migrated
        // so budgets deleted on another device are never resurrected.
        if (shouldMigrate) {
          for (const [mKey, amount] of Object.entries(localMonthlyFallback)) {
            if (!monthlyMap[mKey] && amount > 0) {
              monthlyMap[mKey] = amount;
              void upsertBudgetInDb({ monthKey: mKey, amount }).catch(() => {});
            }
          }
        }

        setBudgets(monthlyMap);
        setCategoryBudgets(catMap);
      } catch (err) {
        if (sessionEpochRef.current !== epoch) return;
        if (err instanceof UnauthorizedError) {
          handleSessionExpired();
          return;
        }
        setDbError((prev) =>
          prev ?? (err instanceof Error ? err.message : 'Failed to load budgets.')
        );
      }
    },
    [handleSessionExpired]
  );

  const loadExpensesFromDatabase = useCallback(
    async (categoryList: Category[], epoch?: number) => {
      const targetEpoch = epoch ?? sessionEpochRef.current;
      setIsLoadingExpenses(true);
      setDbError(null);
      try {
        const rows = await fetchExpensesFromDb();
        if (sessionEpochRef.current !== targetEpoch) return;
        setExpenses(
          rows.map((row) => normalizeExpenseCategory(row, categoryList))
        );
      } catch (err) {
        if (sessionEpochRef.current !== targetEpoch) return;
        if (err instanceof UnauthorizedError) {
          handleSessionExpired();
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load expenses from Supabase.';
        setDbError(message);
      } finally {
        if (sessionEpochRef.current === targetEpoch) {
          setIsLoadingExpenses(false);
        }
      }
    },
    [handleSessionExpired]
  );

  const loadPreferencesFromDatabase = useCallback(
    async (
      userId: string,
      localCategoriesFallback: Category[],
      localBalanceFallback: number | null,
      shouldMigrate: boolean,
      epoch: number
    ): Promise<Category[] | null> => {
      const results = await Promise.allSettled([
        fetchCustomCategoriesFromDb(),
        fetchAvailableBalanceFromDb(),
      ]);
      if (sessionEpochRef.current !== epoch) return null;

      const unauthorized = results.find(
        (r) => r.status === 'rejected' && r.reason instanceof UnauthorizedError
      );
      if (unauthorized) {
        handleSessionExpired();
        return null;
      }

      const [catRes, balRes] = results;
      let mergedCategories = localCategoriesFallback;

      if (catRes.status === 'fulfilled') {
        const dbCustomCategories = catRes.value;
        const mergedCustom = [...dbCustomCategories];
        const existingIds = new Set(dbCustomCategories.map((c) => c.id));
        const existingNames = new Set(
          dbCustomCategories.map((c) => c.name.trim().toLowerCase())
        );

        if (shouldMigrate) {
          for (const localCat of localCategoriesFallback) {
            if (localCat.isDefault) continue;
            const lowerName = localCat.name.trim().toLowerCase();
            if (existingIds.has(localCat.id) || existingNames.has(lowerName)) {
              continue;
            }
            try {
              const migrated = await upsertCustomCategoryInDb({
                id: localCat.id,
                name: localCat.name,
                color: localCat.color,
              });
              if (sessionEpochRef.current !== epoch) return null;
              mergedCustom.push(migrated);
              existingIds.add(migrated.id);
              existingNames.add(migrated.name.trim().toLowerCase());
            } catch {
              mergedCustom.push(localCat);
            }
          }
        }

        mergedCategories = [...DEFAULT_CATEGORIES, ...mergedCustom];
        setCategories(mergedCategories);
      }

      if (balRes.status === 'fulfilled') {
        const dbBalance = balRes.value;
        if (dbBalance !== null) {
          setAvailableBalance(dbBalance);
        } else if (shouldMigrate && localBalanceFallback !== null) {
          setAvailableBalance(localBalanceFallback);
          void saveAvailableBalanceInDb(localBalanceFallback).catch(() => {});
        } else {
          setAvailableBalance(null);
        }
      }

      if (catRes.status === 'fulfilled' && balRes.status === 'fulfilled' && shouldMigrate) {
        markMigratedToDb(userId);
      }

      return mergedCategories;
    },
    [handleSessionExpired]
  );

  useEffect(() => {
    let active = true;

    async function bootstrapAuth() {
      const hashStr = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : '';
      const hashParams = new URLSearchParams(hashStr);
      const searchParams = new URLSearchParams(window.location.search);

      const hashType = hashParams.get('type');
      const queryType = searchParams.get('type');
      const hashAccessToken = hashParams.get('access_token');
      const hashRefreshToken = hashParams.get('refresh_token');
      const queryTokenHash = searchParams.get('token_hash');
      const linkErrorCode =
        hashParams.get('error_code') || searchParams.get('error_code');
      const linkError =
        hashParams.get('error_description') ||
        searchParams.get('error_description');

      if (
        hashStr ||
        searchParams.has('token_hash') ||
        searchParams.has('type') ||
        searchParams.has('error_description') ||
        searchParams.has('error_code')
      ) {
        window.history.replaceState(null, '', window.location.pathname);
      }

      if (linkError || linkErrorCode) {
        if (active) {
          setAuthNotice(
            linkErrorCode === 'otp_expired'
              ? 'That email link has expired or was already used. Try signing in with your email and password, or click "Resend Confirmation Email" below.'
              : (linkError ?? 'Authentication link failed. Please try again.')
          );
          setInitialAuthMode('login');
          setIsCheckingAuth(false);
        }
        return;
      }

      if (
        (hashType === 'recovery' && hashAccessToken) ||
        (queryType === 'recovery' && queryTokenHash)
      ) {
        if (active) {
          setRecoveryTokens({
            accessToken: hashAccessToken ?? undefined,
            refreshToken: hashRefreshToken ?? undefined,
            tokenHash: queryTokenHash ?? undefined,
          });
          setInitialAuthMode('reset');
          setIsCheckingAuth(false);
        }
        return;
      }

      if (hashType === 'signup' && hashAccessToken) {
        if (active) {
          setAuthNotice(
            'Your email has been confirmed! Please sign in to view your dashboard.'
          );
        }
      }

      try {
        const user = await getSessionUser();
        if (!active) return;

        if (user) {
          const epoch = ++sessionEpochRef.current;
          const shouldMigrate = !hasMigratedToDb(user.id);
          const userCategories = loadCategories(user.id);
          const userBudgets = loadBudgets(user.id);
          const userBalance = loadBalance(user.id);
          setCategories(userCategories);
          setBudgets(userBudgets);
          setAvailableBalance(userBalance);
          setAuthUser(user);
          void loadPreferencesFromDatabase(
            user.id,
            userCategories,
            userBalance,
            shouldMigrate,
            epoch
          ).then((mergedCategories) => {
            if (!mergedCategories || sessionEpochRef.current !== epoch) return;
            void loadExpensesFromDatabase(mergedCategories, epoch);
          });
          void loadBudgetsFromDatabase(userBudgets, shouldMigrate, epoch);
          void loadFinanceDataFromDatabase(epoch);
        }
      } catch {
        // Stay on login screen if session check fails
      } finally {
        if (active) {
          setIsCheckingAuth(false);
        }
      }
    }

    void bootstrapAuth();

    return () => {
      active = false;
    };
  }, [
    loadExpensesFromDatabase,
    loadBudgetsFromDatabase,
    loadFinanceDataFromDatabase,
    loadPreferencesFromDatabase,
  ]);

  useEffect(() => {
    if (!authUser) return;
    saveCategories(categories, authUser.id);
  }, [categories, authUser]);

  useEffect(() => {
    if (!authUser) return;
    saveBudgets(budgets, authUser.id);
  }, [budgets, authUser]);

  useEffect(() => {
    if (!authUser) return;
    saveBalance(availableBalance, authUser.id);
  }, [availableBalance, authUser]);

  function handleAuthSuccess(user: AuthUser) {
    const epoch = ++sessionEpochRef.current;
    const shouldMigrate = !hasMigratedToDb(user.id);
    const userCategories = loadCategories(user.id);
    const userBudgets = loadBudgets(user.id);
    const userBalance = loadBalance(user.id);
    setCategories(userCategories);
    setBudgets(userBudgets);
    setCategoryBudgets({});
    setAvailableBalance(userBalance);
    setActiveTab('dashboard');
    setExpensesCategoryFilter('all');
    setAuthNotice(null);
    setRecoveryTokens(null);
    setInitialAuthMode('login');
    setAuthUser(user);
    pushToast(`Welcome, ${user.fullName}!`);
    void loadPreferencesFromDatabase(
      user.id,
      userCategories,
      userBalance,
      shouldMigrate,
      epoch
    ).then((mergedCategories) => {
      if (!mergedCategories || sessionEpochRef.current !== epoch) return;
      void loadExpensesFromDatabase(mergedCategories, epoch);
    });
    void loadBudgetsFromDatabase(userBudgets, shouldMigrate, epoch);
    void loadFinanceDataFromDatabase(epoch);
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    const currentUserId = authUser?.id;
    try {
      await logoutSession();
    } catch {
      // Proceed to clear client session state even if network call fails
    } finally {
      if (currentUserId) {
        clearCachedUserPreferences(currentUserId);
      }
      resetClientSessionState('You have been logged out securely.');
      setInitialAuthMode('login');
      setIsLoggingOut(false);
    }
  }

  const availableMonths = useMemo(() => {
    const set = new Set<string>([getCurrentMonthKey(), selectedMonth]);
    for (const exp of expenses) {
      if (exp.date.length >= 7) {
        set.add(exp.date.slice(0, 7));
      }
    }
    for (const inc of incomes) {
      if (inc.date.length >= 7) {
        set.add(inc.date.slice(0, 7));
      }
    }
    for (const key of Object.keys(budgets)) {
      if (/^\d{4}-\d{2}$/.test(key)) {
        set.add(key);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [expenses, incomes, budgets, selectedMonth]);

  const monthExpenses = useMemo(
    () => expenses.filter((exp) => exp.date.startsWith(selectedMonth)),
    [expenses, selectedMonth]
  );

  const accountsWithBalances = useMemo(
    () => computeAccountBalances(accounts, expenses, incomes),
    [accounts, expenses, incomes]
  );

  const cashFlowSummary = useMemo(
    () =>
      computeCashFlowSummary({
        monthKey: selectedMonth,
        expenses,
        incomes,
      }),
    [selectedMonth, expenses, incomes]
  );

  const upcomingReminders = useMemo(
    () => buildUpcomingReminders({ recurringItems, loans, horizonDays: 7 }),
    [recurringItems, loans]
  );

  const currentBudget = budgets[selectedMonth] ?? null;
  const currentCategoryBudgets = categoryBudgets[selectedMonth] ?? {};

  const allTimeTotal = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  function handleOpenAddExpense() {
    setEditingExpense(null);
    setExpenseDraft(null);
    setIsExpenseModalOpen(true);
  }

  function handleOpenEditExpense(expense: Expense) {
    setEditingExpense(expense);
    setExpenseDraft(null);
    setIsExpenseModalOpen(true);
  }

  function handleDuplicateExpense(expense: Expense) {
    setEditingExpense(null);
    setExpenseDraft({
      name: expense.name,
      amount: expense.amount,
      categoryId: expense.categoryId,
      date: getTodayISO(),
      accountId: expense.accountId ?? null,
    });
    setIsExpenseModalOpen(true);
  }

  function triggerProactiveBudgetAlerts(
    nextExpenses: Expense[],
    entryMonth: string,
    affectedCategoryId: string
  ) {
    const monthlyLimit = budgets[entryMonth] ?? null;
    const catLimits = categoryBudgets[entryMonth] ?? {};
    const relevantCategoryLimits = catLimits[affectedCategoryId]
      ? { [affectedCategoryId]: catLimits[affectedCategoryId] }
      : {};
    if (!monthlyLimit && Object.keys(relevantCategoryLimits).length === 0) {
      return;
    }

    const monthEntries = nextExpenses.filter((e) => e.date.startsWith(entryMonth));
    const alerts = buildSpendingAlerts({
      monthKey: entryMonth,
      monthExpenses: monthEntries,
      categories,
      monthlyBudget: monthlyLimit,
      categoryBudgets: relevantCategoryLimits,
    });

    for (const alert of alerts.slice(0, 2)) {
      pushToast(alert.title, alert.severity === 'danger' ? 'danger' : 'info');
    }
  }

  async function handleSaveExpense(data: {
    name: string;
    amount: number;
    categoryId: string;
    date: string;
    accountId: string | null;
  }) {
    const entryMonth = data.date.slice(0, 7);

    try {
      let savedCategoryId: string;
      let latestExpenses: Expense[] = [];

      if (editingExpense) {
        const updated = await updateExpenseInDb(editingExpense.id, data);
        const normalized = normalizeExpenseCategory(updated, categories);
        savedCategoryId = normalized.categoryId;
        setExpenses((prev) => {
          latestExpenses = prev.map((item) =>
            item.id === editingExpense.id ? normalized : item
          );
          return latestExpenses;
        });
        setDbError(null);
        pushToast(`Updated "${data.name}" (${formatINR(data.amount)})`);
      } else {
        const created = await createExpenseInDb(data);
        const normalized = normalizeExpenseCategory(created, categories);
        savedCategoryId = normalized.categoryId;
        setExpenses((prev) => {
          latestExpenses = [normalized, ...prev];
          return latestExpenses;
        });
        if (entryMonth && entryMonth !== selectedMonth) {
          setSelectedMonth(entryMonth);
        }
        setDbError(null);
        pushToast(`Added "${data.name}" (${formatINR(data.amount)})`);
      }

      if (entryMonth && latestExpenses.length > 0) {
        triggerProactiveBudgetAlerts(latestExpenses, entryMonth, savedCategoryId);
      }

      setIsExpenseModalOpen(false);
      setEditingExpense(null);
      setExpenseDraft(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleConfirmDeleteExpense() {
    if (!deletingExpense) return;
    const target = deletingExpense;
    try {
      await deleteExpenseFromDb(target.id);
      setExpenses((prev) => prev.filter((item) => item.id !== target.id));
      setDeletingExpense(null);
      setDbError(null);
      pushToast(`Deleted "${target.name}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleAddCategory(
    rawName: string,
    color: string
  ): Promise<{ ok: boolean; category?: Category; error?: string }> {
    const trimmed = rawName.trim();
    if (!trimmed) {
      return { ok: false, error: 'Please enter a category name.' };
    }
    const exists = categories.some(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      return { ok: false, error: 'A category with that name already exists.' };
    }

    try {
      const created = await upsertCustomCategoryInDb({
        name: trimmed,
        color,
      });
      setCategories((prev) =>
        prev.some((c) => c.id === created.id)
          ? prev.map((c) => (c.id === created.id ? created : c))
          : [...prev, created]
      );
      pushToast(`Category "${created.name}" added`);
      return { ok: true, category: created };
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return { ok: false, error: 'Your session expired. Please sign in again.' };
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Could not save category to Supabase.';
      return { ok: false, error: message };
    }
  }

  async function handleDeleteCategory(categoryId: string) {
    const target = categories.find((c) => c.id === categoryId);
    if (!target || target.isDefault) return;

    const fallbackId =
      categories.find((c) => c.id === 'other')?.id ?? categories[0]?.id ?? 'other';

    const affected = expenses.filter((exp) => exp.categoryId === categoryId);
    if (affected.length > 0) {
      try {
        await reassignExpenseCategoryInDb(categoryId, fallbackId);
        // Immediately reflect reassignment locally so a subsequent delete error cannot desync state
        setExpenses((prev) =>
          prev.map((exp) =>
            exp.categoryId === categoryId ? { ...exp, categoryId: fallbackId } : exp
          )
        );
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          handleSessionExpired();
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Could not reassign expenses in Supabase before deleting category.';
        setDbError(message);
        pushToast(message, 'danger');
        return;
      }
    }

    try {
      await deleteCustomCategoryFromDb(categoryId);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Could not delete category from Supabase.';
      setDbError(message);
      pushToast(message, 'danger');
      return;
    }

    setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    setCategoryBudgets((prev) => {
      const next: CategoryBudgetMap = {};
      for (const [mKey, map] of Object.entries(prev)) {
        if (categoryId in map) {
          const rest = { ...map };
          delete rest[categoryId];
          next[mKey] = rest;
        } else {
          next[mKey] = map;
        }
      }
      return next;
    });
    if (expensesCategoryFilter === categoryId) {
      setExpensesCategoryFilter('all');
    }
    pushToast(`Removed category "${target.name}"`, 'info');
  }

  function handleOpenMonthlyBudgetModal() {
    setBudgetTargetCategoryId(null);
    setIsBudgetModalOpen(true);
  }

  function handleOpenCategoryBudgetModal(categoryId: string) {
    setBudgetTargetCategoryId(categoryId);
    setIsBudgetModalOpen(true);
  }

  async function handleSaveBudget(amount: number) {
    const targetCatId = budgetTargetCategoryId;
    try {
      await upsertBudgetInDb({
        monthKey: selectedMonth,
        categoryId: targetCatId ?? MONTHLY_BUDGET_CATEGORY_KEY,
        amount,
      });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }

    if (targetCatId) {
      const catName =
        categories.find((c) => c.id === targetCatId)?.name ?? 'Category';
      setCategoryBudgets((prev) => ({
        ...prev,
        [selectedMonth]: {
          ...(prev[selectedMonth] ?? {}),
          [targetCatId]: amount,
        },
      }));
      pushToast(
        `${catName} limit set to ${formatINR(amount)} for ${formatShortMonthLabel(selectedMonth)}`
      );
    } else {
      setBudgets((prev) => ({
        ...prev,
        [selectedMonth]: amount,
      }));
      pushToast(
        `Budget set to ${formatINR(amount)} for ${formatShortMonthLabel(selectedMonth)}`
      );
    }

    setIsBudgetModalOpen(false);
    setBudgetTargetCategoryId(null);
  }

  async function handleRemoveModalBudget() {
    const targetCatId = budgetTargetCategoryId;
    try {
      await deleteBudgetFromDb({
        monthKey: selectedMonth,
        categoryId: targetCatId ?? MONTHLY_BUDGET_CATEGORY_KEY,
      });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }

    if (targetCatId) {
      const catName =
        categories.find((c) => c.id === targetCatId)?.name ?? 'Category';
      setCategoryBudgets((prev) => {
        const monthMap = { ...(prev[selectedMonth] ?? {}) };
        delete monthMap[targetCatId];
        return { ...prev, [selectedMonth]: monthMap };
      });
      pushToast(
        `Removed ${catName} limit for ${formatShortMonthLabel(selectedMonth)}`,
        'info'
      );
    } else {
      setBudgets((prev) => {
        const next = { ...prev };
        delete next[selectedMonth];
        return next;
      });
      pushToast(
        `Removed monthly budget for ${formatShortMonthLabel(selectedMonth)}`,
        'info'
      );
    }

    setIsBudgetModalOpen(false);
    setBudgetTargetCategoryId(null);
  }

  async function handleClearBudget() {
    try {
      await deleteBudgetFromDb({
        monthKey: selectedMonth,
        categoryId: MONTHLY_BUDGET_CATEGORY_KEY,
      });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to remove monthly budget.';
      pushToast(message, 'danger');
      return;
    }

    setBudgets((prev) => {
      const next = { ...prev };
      delete next[selectedMonth];
      return next;
    });
    pushToast(
      `Removed monthly budget for ${formatShortMonthLabel(selectedMonth)}`,
      'info'
    );
  }

  async function handleSaveAccount(data: {
    name: string;
    accountType: AccountType;
    openingBalance: number;
    creditLimit: number | null;
    billingDay: number | null;
    dueDay: number | null;
  }) {
    try {
      if (editingAccount) {
        const updated = await updateAccountInDb(editingAccount.id, data);
        setAccounts((prev) =>
          prev.map((a) => (a.id === editingAccount.id ? updated : a))
        );
        pushToast(`Updated account "${updated.name}"`);
      } else {
        const created = await createAccountInDb(data);
        setAccounts((prev) => [...prev, created]);
        pushToast(`Added account "${created.name}"`);
      }
      setIsAccountModalOpen(false);
      setEditingAccount(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleConfirmDeleteAccount() {
    if (!deletingAccount) return;
    const target = deletingAccount;
    try {
      await deleteAccountFromDb(target.id);
      setAccounts((prev) => prev.filter((a) => a.id !== target.id));
      setExpenses((prev) =>
        prev.map((e) => (e.accountId === target.id ? { ...e, accountId: null } : e))
      );
      setIncomes((prev) =>
        prev.map((i) => (i.accountId === target.id ? { ...i, accountId: null } : i))
      );
      setRecurringItems((prev) =>
        prev.map((r) => (r.accountId === target.id ? { ...r, accountId: null } : r))
      );
      setLoans((prev) =>
        prev.map((l) => (l.accountId === target.id ? { ...l, accountId: null } : l))
      );
      setDeletingAccount(null);
      pushToast(`Removed account "${target.name}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Failed to delete account.';
      pushToast(msg, 'danger');
      throw err;
    }
  }

  async function handleSaveIncome(data: {
    source: string;
    amount: number;
    category: string;
    date: string;
    accountId: string | null;
  }) {
    try {
      if (editingIncome) {
        const updated = await updateIncomeInDb(editingIncome.id, data);
        setIncomes((prev) =>
          prev.map((i) => (i.id === editingIncome.id ? updated : i))
        );
        pushToast(`Updated income "${updated.source}" (${formatINR(updated.amount)})`);
      } else {
        const created = await createIncomeInDb(data);
        setIncomes((prev) => [created, ...prev]);
        const entryMonth = created.date.slice(0, 7);
        if (entryMonth && entryMonth !== selectedMonth) {
          setSelectedMonth(entryMonth);
        }
        pushToast(`Added income "${created.source}" (${formatINR(created.amount)})`);
      }
      setIsIncomeModalOpen(false);
      setEditingIncome(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleConfirmDeleteIncome() {
    if (!deletingIncome) return;
    const target = deletingIncome;
    try {
      await deleteIncomeFromDb(target.id);
      setIncomes((prev) => prev.filter((i) => i.id !== target.id));
      setDeletingIncome(null);
      pushToast(`Deleted income "${target.source}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to delete income entry.',
        'danger'
      );
    }
  }

  async function handleSaveRecurring(data: {
    kind: RecurringKind;
    title: string;
    amount: number;
    category: string;
    frequency: RecurringFrequency;
    nextDueDate: string;
    accountId: string | null;
    autoLog: boolean;
    isActive: boolean;
  }) {
    try {
      if (editingRecurring) {
        const updated = await updateRecurringInDb(editingRecurring.id, data);
        setRecurringItems((prev) =>
          prev.map((r) => (r.id === editingRecurring.id ? updated : r))
        );
        pushToast(`Updated "${updated.title}"`);
      } else {
        const created = await createRecurringInDb(data);
        setRecurringItems((prev) => [...prev, created]);
        pushToast(`Saved "${created.title}"`);
      }
      setIsRecurringModalOpen(false);
      setEditingRecurring(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleProcessRecurring(item: RecurringItem) {
    try {
      const result = await processRecurringInDb(item.id, getTodayISO());
      setRecurringItems((prev) =>
        prev.map((r) => (r.id === item.id ? result.recurringItem : r))
      );
      if (result.createdExpense) {
        const normalized = normalizeExpenseCategory(
          result.createdExpense,
          categories
        );
        setExpenses((prev) => [normalized, ...prev]);
      }
      if (result.createdIncome) {
        setIncomes((prev) => [result.createdIncome!, ...prev]);
      }
      pushToast(
        `Logged "${item.title}" (${formatINR(item.amount)}) · Next due ${formatDisplayDate(result.recurringItem.nextDueDate)}`
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to log recurring item.',
        'danger'
      );
    }
  }

  async function handleConfirmDeleteRecurring() {
    if (!deletingRecurring) return;
    const target = deletingRecurring;
    try {
      await deleteRecurringFromDb(target.id);
      setRecurringItems((prev) => prev.filter((r) => r.id !== target.id));
      setDeletingRecurring(null);
      pushToast(`Deleted "${target.title}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to delete recurring item.',
        'danger'
      );
    }
  }

  async function handleSaveGoal(data: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string | null;
  }) {
    try {
      if (editingGoal) {
        const updated = await updateGoalInDb(editingGoal.id, data);
        setGoals((prev) =>
          prev.map((g) => (g.id === editingGoal.id ? updated : g))
        );
        pushToast(`Updated goal "${updated.title}"`);
      } else {
        const created = await createGoalInDb(data);
        setGoals((prev) => [...prev, created]);
        pushToast(`Created goal "${created.title}"`);
      }
      setIsGoalModalOpen(false);
      setEditingGoal(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleContributeGoal(goalId: string, amount: number) {
    try {
      const updated = await contributeGoalInDb(goalId, amount);
      setGoals((prev) => prev.map((g) => (g.id === goalId ? updated : g)));
      setContributingGoal(null);
      pushToast(`Added ${formatINR(amount)} to "${updated.title}"`);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handleConfirmDeleteGoal() {
    if (!deletingGoal) return;
    const target = deletingGoal;
    try {
      await deleteGoalFromDb(target.id);
      setGoals((prev) => prev.filter((g) => g.id !== target.id));
      setDeletingGoal(null);
      pushToast(`Deleted goal "${target.title}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to delete goal.',
        'danger'
      );
    }
  }

  async function handleSaveLoan(data: {
    title: string;
    lender: string;
    principal: number;
    interestRate: number;
    emiAmount: number;
    remainingBalance: number;
    tenureMonths: number;
    paidEmis: number;
    nextDueDate: string | null;
    accountId: string | null;
  }) {
    try {
      if (editingLoan) {
        const updated = await updateLoanInDb(editingLoan.id, data);
        setLoans((prev) =>
          prev.map((l) => (l.id === editingLoan.id ? updated : l))
        );
        pushToast(`Updated loan "${updated.title}"`);
      } else {
        const created = await createLoanInDb(data);
        setLoans((prev) => [...prev, created]);
        pushToast(`Added loan "${created.title}"`);
      }
      setIsLoanModalOpen(false);
      setEditingLoan(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      throw err;
    }
  }

  async function handlePayLoanEmi(loan: LoanItem) {
    try {
      const result = await payLoanEmiInDb(loan.id, {
        date: getTodayISO(),
        logAsExpense: true,
      });
      setLoans((prev) => prev.map((l) => (l.id === loan.id ? result.loan : l)));
      if (result.createdExpense) {
        const normalized = normalizeExpenseCategory(
          result.createdExpense,
          categories
        );
        setExpenses((prev) => [normalized, ...prev]);
      }
      pushToast(
        `Paid EMI (${formatINR(loan.emiAmount)}) for "${loan.title}" · Remaining ${formatINR(result.loan.remainingBalance)}`
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to pay loan EMI.',
        'danger'
      );
    }
  }

  async function handleConfirmDeleteLoan() {
    if (!deletingLoan) return;
    const target = deletingLoan;
    try {
      await deleteLoanFromDb(target.id);
      setLoans((prev) => prev.filter((l) => l.id !== target.id));
      setDeletingLoan(null);
      pushToast(`Deleted loan "${target.title}"`, 'info');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        err instanceof Error ? err.message : 'Failed to delete loan.',
        'danger'
      );
    }
  }

  function handleFilterByCategory(categoryId: string) {
    setExpensesCategoryFilter(categoryId);
    setActiveTab('expenses');
  }

  function handleExportFilteredCSV(filtered: Expense[]) {
    if (filtered.length === 0) {
      pushToast('No matching expenses to export', 'info');
      return;
    }
    const count = downloadExpensesCSV(
      filtered,
      categories,
      `filtered-expenses-${getTodayISO()}.csv`
    );
    pushToast(`Exported ${count} ${count === 1 ? 'expense' : 'expenses'} to CSV`);
  }

  function handleExportMonthlyReport() {
    if (monthExpenses.length === 0) {
      pushToast(
        `No expenses in ${formatShortMonthLabel(selectedMonth)} to export`,
        'info'
      );
      return;
    }
    const count = downloadMonthlyReportCSV(
      selectedMonth,
      expenses,
      categories,
      currentBudget
    );
    pushToast(
      `Exported ${formatShortMonthLabel(selectedMonth)} report (${count} entries)`
    );
  }

  function handleExportYearlyReport() {
    const year = selectedMonth.slice(0, 4);
    const hasYearExpenses = expenses.some((e) => e.date.startsWith(`${year}-`));
    if (!hasYearExpenses) {
      pushToast(`No expenses in ${year} to export`, 'info');
      return;
    }
    const count = downloadYearlyReportCSV(year, expenses, categories);
    pushToast(`Exported ${year} yearly report (${count} entries)`);
  }

  function handleExportDateRangeReport(payload: {
    from: string;
    to: string;
    label: string;
    expenses: Expense[];
  }) {
    if (payload.expenses.length === 0) {
      pushToast(`No expenses in ${payload.label} to export`, 'info');
      return;
    }
    const count = downloadDateRangeReportCSV({
      ...payload,
      categories,
      availableBalance,
    });
    pushToast(`Exported ${payload.label} report (${count} entries)`);
  }

  async function handleExportExcelReport(payload: {
    title: string;
    periodLabel: string;
    expenses: Expense[];
    budget?: number | null;
  }) {
    if (payload.expenses.length === 0) {
      pushToast(`No expenses in ${payload.periodLabel} to export`, 'info');
      return;
    }
    try {
      const count = await downloadFinancialExcelReport({
        title: payload.title,
        periodLabel: payload.periodLabel,
        expenses: payload.expenses,
        categories,
        totalBudget: payload.budget ?? null,
        availableBalance,
      });
      pushToast(
        `Exported ${payload.periodLabel} Excel workbook (${count} entries)`
      );
    } catch {
      pushToast('Could not generate Excel report right now.', 'danger');
    }
  }

  async function handleExportPdfReport(payload: {
    title: string;
    periodLabel: string;
    expenses: Expense[];
    budget?: number | null;
  }) {
    if (payload.expenses.length === 0) {
      pushToast(`No expenses in ${payload.periodLabel} to export`, 'info');
      return;
    }
    try {
      const count = await downloadFinancialPdfReport({
        title: payload.title,
        periodLabel: payload.periodLabel,
        accountLabel: authUser ? `${authUser.fullName} (${authUser.email})` : undefined,
        expenses: payload.expenses,
        categories,
        totalBudget: payload.budget ?? null,
      });
      pushToast(
        `Downloaded ${payload.periodLabel} PDF statement (${count} entries)`
      );
    } catch {
      pushToast('Could not generate PDF statement right now.', 'danger');
    }
  }

  async function handleSaveBalance(amount: number | null) {
    try {
      const savedBalance = await saveAvailableBalanceInDb(amount);
      setAvailableBalance(savedBalance);
      setIsBalanceModalOpen(false);
      if (savedBalance === null) {
        pushToast('Cleared configured available balance', 'info');
      } else {
        pushToast(`Available balance set to ${formatINR(savedBalance)}`);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Could not save available balance to Supabase.';
      pushToast(message, 'danger');
      throw err instanceof Error ? err : new Error(message);
    }
  }

  function handlePrintSummary() {
    window.print();
  }

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
          <IndianRupee className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
          <span>Checking your session...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <AuthView
        initialMode={initialAuthMode}
        initialMessage={authNotice}
        recoveryTokens={recoveryTokens}
        onAuthSuccess={handleAuthSuccess}
        onClearRecovery={() => setRecoveryTokens(null)}
      />
    );
  }

  const activeNavMeta =
    NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-900 print:bg-white">
      <div className="flex min-h-screen flex-col lg:flex-row">
        <aside className="hidden w-[264px] shrink-0 flex-col justify-between border-r border-slate-200 bg-white lg:flex print:hidden">
          <div>
            <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
                <IndianRupee className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <span className="block font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
                  Expense Tracker
                </span>
                <span className="block text-[11px] font-medium text-slate-500">
                  Personal Finance · INR
                </span>
              </div>
            </div>

            <div className="px-4 pt-4">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Workspace
              </p>
              <nav aria-label="Main navigation" className="mt-2 space-y-1">
                {NAV_ITEMS.map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTab(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-teal-700 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 p-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-slate-500">
                  {availableBalance !== null ? 'Available Balance' : 'Total Tracked'}
                </p>
                <button
                  type="button"
                  onClick={() => setIsBalanceModalOpen(true)}
                  className="text-[11px] font-semibold text-teal-800 hover:text-teal-900"
                >
                  {availableBalance !== null ? 'Edit' : 'Set'}
                </button>
              </div>
              <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                {availableBalance !== null
                  ? formatINR(availableBalance - allTimeTotal)
                  : formatINR(allTimeTotal)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {expenses.length} {expenses.length === 1 ? 'entry' : 'entries'} ·{' '}
                {formatINR(allTimeTotal)} spent
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-800">
                  <UserIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {authUser.fullName}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {authUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
              >
                {isLoggingOut ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isLoggingOut ? 'Signing out...' : 'Log Out'}</span>
              </button>
            </div>

            <p className="px-1 text-[11px] leading-relaxed text-slate-400">
              Expenses, budgets, accounts, categories, balance &amp; planning sync to Supabase.
            </p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0 print:pb-0">
          <div className="hidden border-b border-slate-200 px-4 py-4 print:block">
            <h1 className="text-xl font-bold text-slate-900">
              Personal Expense Tracker — {activeNavMeta.label}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Account: {authUser.fullName} ({authUser.email}) · Printed on{' '}
              {formatDisplayDate(getTodayISO())} · Currency: INR (₹)
            </p>
          </div>
          <header className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:z-30 print:hidden">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white lg:hidden">
                  <IndianRupee className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg lg:text-xl">
                    {activeNavMeta.label}
                  </h1>
                  <p className="hidden truncate text-xs text-slate-500 sm:block lg:hidden">
                    {authUser.fullName}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                {(activeTab === 'dashboard' ||
                  activeTab === 'summary' ||
                  activeTab === 'accounts' ||
                  activeTab === 'reports') && (
                  <div className="relative hidden md:block">
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      aria-label="Active month"
                      className="custom-select h-9 rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium whitespace-nowrap text-slate-700 focus:border-teal-700 focus:outline-none"
                    >
                      {availableMonths.map((month) => (
                        <option key={month} value={month}>
                          {formatMonthLabel(month)}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsAssistantOpen(true)}
                  aria-label="AI Coach"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100/80 whitespace-nowrap sm:h-10 sm:px-3"
                >
                  <Sparkles className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <span className="hidden lg:inline">AI Coach</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenAddExpense}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 whitespace-nowrap sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Expense</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={isLoggingOut}
                  aria-label="Log out"
                  title="Log out"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 sm:h-10 sm:px-3 lg:hidden"
                >
                  {isLoggingOut ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span className="hidden xl:inline">Log Out</span>
                </button>
              </div>
            </div>

            {(activeTab === 'dashboard' ||
              activeTab === 'summary' ||
              activeTab === 'accounts' ||
              activeTab === 'reports') && (
              <div className="border-t border-slate-100 px-4 py-2 md:hidden">
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Select month"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  {availableMonths.map((month) => (
                    <option key={month} value={month}>
                      {formatMonthLabel(month)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {dbError && (
              <div
                role="alert"
                className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between print:hidden"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-red-900">
                      Unable to sync with Supabase
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-red-800">
                      {dbError}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadExpensesFromDatabase(categories)}
                  disabled={isLoadingExpenses}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingExpenses ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isLoadingExpenses ? 'Retrying...' : 'Retry Connection'}</span>
                </button>
              </div>
            )}

            {isLoadingExpenses && expenses.length === 0 && !dbError && (
              <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 print:hidden">
                <RefreshCw
                  className="h-4 w-4 animate-spin text-teal-700"
                  aria-hidden="true"
                />
                <span>Loading your expenses from Supabase...</span>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                monthKey={selectedMonth}
                monthExpenses={monthExpenses}
                allExpenses={expenses}
                categories={categories}
                accounts={accountsWithBalances}
                cashFlow={cashFlowSummary}
                upcomingReminders={upcomingReminders}
                budgetAmount={currentBudget}
                categoryBudgets={currentCategoryBudgets}
                availableBalance={availableBalance}
                onOpenBudgetModal={handleOpenMonthlyBudgetModal}
                onOpenCategoryBudgetModal={handleOpenCategoryBudgetModal}
                onClearBudget={() => void handleClearBudget()}
                onOpenBalanceModal={() => setIsBalanceModalOpen(true)}
                onOpenAccounts={() => setActiveTab('accounts')}
                onOpenPlanning={() => setActiveTab('planning')}
                onAddIncome={() => {
                  setEditingIncome(null);
                  setIsIncomeModalOpen(true);
                }}
              />
            )}

            {activeTab !== 'dashboard' && (
              <Suspense
                fallback={
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
                    <span>Loading view...</span>
                  </div>
                }
              >
                {activeTab === 'expenses' && (
                  <ExpensesTableView
                    expenses={expenses}
                    categories={categories}
                    accounts={accounts}
                    availableMonths={availableMonths}
                    defaultMonthFilter="all"
                    selectedCategoryFilter={expensesCategoryFilter}
                    onCategoryFilterChange={setExpensesCategoryFilter}
                    onAddExpense={handleOpenAddExpense}
                    onEditExpense={handleOpenEditExpense}
                    onDuplicateExpense={handleDuplicateExpense}
                    onDeleteExpense={setDeletingExpense}
                    onExportFilteredCSV={handleExportFilteredCSV}
                    onPrintSummary={handlePrintSummary}
                  />
                )}

                {activeTab === 'accounts' && (
                  <AccountsIncomeView
                    monthKey={selectedMonth}
                    accounts={accountsWithBalances}
                    incomes={incomes}
                    cashFlow={cashFlowSummary}
                    onAddAccount={() => {
                      setEditingAccount(null);
                      setIsAccountModalOpen(true);
                    }}
                    onEditAccount={(account) => {
                      setEditingAccount(account);
                      setIsAccountModalOpen(true);
                    }}
                    onDeleteAccount={setDeletingAccount}
                    onAddIncome={() => {
                      setEditingIncome(null);
                      setIsIncomeModalOpen(true);
                    }}
                    onEditIncome={(income) => {
                      setEditingIncome(income);
                      setIsIncomeModalOpen(true);
                    }}
                    onDeleteIncome={setDeletingIncome}
                  />
                )}

                {activeTab === 'planning' && (
                  <PlanningView
                    recurringItems={recurringItems}
                    goals={goals}
                    loans={loans}
                    categories={categories}
                    accounts={accounts}
                    onAddRecurring={() => {
                      setEditingRecurring(null);
                      setIsRecurringModalOpen(true);
                    }}
                    onEditRecurring={(item) => {
                      setEditingRecurring(item);
                      setIsRecurringModalOpen(true);
                    }}
                    onProcessRecurring={handleProcessRecurring}
                    onDeleteRecurring={setDeletingRecurring}
                    onAddGoal={() => {
                      setEditingGoal(null);
                      setIsGoalModalOpen(true);
                    }}
                    onEditGoal={(goal) => {
                      setEditingGoal(goal);
                      setIsGoalModalOpen(true);
                    }}
                    onContributeGoal={(goal) => setContributingGoal(goal)}
                    onDeleteGoal={setDeletingGoal}
                    onAddLoan={() => {
                      setEditingLoan(null);
                      setIsLoanModalOpen(true);
                    }}
                    onEditLoan={(loan) => {
                      setEditingLoan(loan);
                      setIsLoanModalOpen(true);
                    }}
                    onPayLoanEmi={handlePayLoanEmi}
                    onDeleteLoan={setDeletingLoan}
                  />
                )}

                {activeTab === 'reports' && (
                  <ReportsView
                    monthKey={selectedMonth}
                    allExpenses={expenses}
                    onExportDateRangeReport={handleExportDateRangeReport}
                    onExportYearlyReport={handleExportYearlyReport}
                    onExportPdfReport={handleExportPdfReport}
                  />
                )}

                {activeTab === 'summary' && (
                  <MonthlySummaryView
                    monthKey={selectedMonth}
                    availableMonths={availableMonths}
                    onChangeMonth={setSelectedMonth}
                    monthExpenses={monthExpenses}
                    allExpenses={expenses}
                    categories={categories}
                    budgetAmount={currentBudget}
                    onAddExpense={handleOpenAddExpense}
                    onOpenBudgetModal={handleOpenMonthlyBudgetModal}
                    onClearBudget={() => void handleClearBudget()}
                    onExportMonthlyReport={handleExportMonthlyReport}
                    onExportYearlyReport={handleExportYearlyReport}
                    onExportExcelReport={handleExportExcelReport}
                    onExportPdfReport={handleExportPdfReport}
                    onPrintSummary={handlePrintSummary}
                  />
                )}

                {activeTab === 'categories' && (
                  <CategoriesView
                    categories={categories}
                    expenses={expenses}
                    monthKey={selectedMonth}
                    monthExpenses={monthExpenses}
                    categoryBudgets={currentCategoryBudgets}
                    onAddCategory={handleAddCategory}
                    onDeleteCategory={handleDeleteCategory}
                    onFilterByCategory={handleFilterByCategory}
                    onOpenCategoryBudget={handleOpenCategoryBudgetModal}
                  />
                )}
              </Suspense>
            )}
          </main>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid h-14 grid-cols-7 border-t border-slate-200 bg-white lg:hidden print:hidden"
      >
        {NAV_ITEMS.map(({ id, shortLabel, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <ExpenseFormModal
        isOpen={isExpenseModalOpen}
        editingExpense={editingExpense}
        initialDraft={expenseDraft}
        categories={categories}
        accounts={accounts}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setEditingExpense(null);
          setExpenseDraft(null);
        }}
        onUnauthorized={handleSessionExpired}
        onSave={handleSaveExpense}
        onQuickAddCategory={handleAddCategory}
      />

      <AccountFormModal
        isOpen={isAccountModalOpen}
        editingAccount={editingAccount}
        onClose={() => {
          setIsAccountModalOpen(false);
          setEditingAccount(null);
        }}
        onSave={handleSaveAccount}
      />

      <IncomeFormModal
        isOpen={isIncomeModalOpen}
        editingIncome={editingIncome}
        accounts={accounts}
        onClose={() => {
          setIsIncomeModalOpen(false);
          setEditingIncome(null);
        }}
        onSave={handleSaveIncome}
      />

      <ConfirmActionModal
        isOpen={Boolean(deletingAccount)}
        title={`Delete "${deletingAccount?.name ?? 'account'}"?`}
        description="This removes the account or credit card from your tracker. Any expenses or incomes previously linked to it will be kept and unlinked."
        confirmLabel="Delete Account"
        onCancel={() => setDeletingAccount(null)}
        onConfirm={handleConfirmDeleteAccount}
      />

      <ConfirmActionModal
        isOpen={Boolean(deletingIncome)}
        title={`Delete "${deletingIncome?.source ?? 'income'}"?`}
        description="This permanently removes this income entry from your records and recalculates your account balance and monthly cash flow."
        confirmLabel="Delete Income"
        onCancel={() => setDeletingIncome(null)}
        onConfirm={handleConfirmDeleteIncome}
      />

      <RecurringFormModal
        isOpen={isRecurringModalOpen}
        editingItem={editingRecurring}
        categories={categories}
        accounts={accounts}
        onClose={() => {
          setIsRecurringModalOpen(false);
          setEditingRecurring(null);
        }}
        onSave={handleSaveRecurring}
      />

      <GoalFormModal
        isOpen={isGoalModalOpen}
        editingGoal={editingGoal}
        onClose={() => {
          setIsGoalModalOpen(false);
          setEditingGoal(null);
        }}
        onSave={handleSaveGoal}
      />

      <GoalContributeModal
        goal={contributingGoal}
        onClose={() => setContributingGoal(null)}
        onContribute={handleContributeGoal}
      />

      <LoanFormModal
        isOpen={isLoanModalOpen}
        editingLoan={editingLoan}
        accounts={accounts}
        onClose={() => {
          setIsLoanModalOpen(false);
          setEditingLoan(null);
        }}
        onSave={handleSaveLoan}
      />

      <ConfirmActionModal
        isOpen={Boolean(deletingRecurring)}
        title={`Delete "${deletingRecurring?.title ?? 'recurring item'}"?`}
        description="This removes this recurring reminder from your schedule. Previously logged transactions are kept."
        confirmLabel="Delete Item"
        onCancel={() => setDeletingRecurring(null)}
        onConfirm={handleConfirmDeleteRecurring}
      />

      <ConfirmActionModal
        isOpen={Boolean(deletingGoal)}
        title={`Delete "${deletingGoal?.title ?? 'goal'}"?`}
        description="This removes this savings goal from your tracker."
        confirmLabel="Delete Goal"
        onCancel={() => setDeletingGoal(null)}
        onConfirm={handleConfirmDeleteGoal}
      />

      <ConfirmActionModal
        isOpen={Boolean(deletingLoan)}
        title={`Delete "${deletingLoan?.title ?? 'loan'}"?`}
        description="This removes this loan tracker. Any previously logged EMI expenses remain in your transaction history."
        confirmLabel="Delete Loan"
        onCancel={() => setDeletingLoan(null)}
        onConfirm={handleConfirmDeleteLoan}
      />

      <AssistantDrawer
        isOpen={isAssistantOpen}
        monthKey={selectedMonth}
        onClose={() => setIsAssistantOpen(false)}
        onUnauthorized={handleSessionExpired}
      />

      <BudgetModal
        isOpen={isBudgetModalOpen}
        monthKey={selectedMonth}
        currentBudget={
          budgetTargetCategoryId
            ? currentCategoryBudgets[budgetTargetCategoryId] ?? null
            : currentBudget
        }
        categoryName={
          budgetTargetCategoryId
            ? categories.find((c) => c.id === budgetTargetCategoryId)?.name ?? null
            : null
        }
        onClose={() => {
          setIsBudgetModalOpen(false);
          setBudgetTargetCategoryId(null);
        }}
        onSaveBudget={handleSaveBudget}
        onRemoveBudget={handleRemoveModalBudget}
      />

      <BalanceModal
        isOpen={isBalanceModalOpen}
        currentBalance={availableBalance}
        onClose={() => setIsBalanceModalOpen(false)}
        onSaveBalance={handleSaveBalance}
      />

      <DeleteConfirmModal
        expense={deletingExpense}
        onCancel={() => setDeletingExpense(null)}
        onConfirm={handleConfirmDeleteExpense}
      />

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-20 right-4 z-50 flex flex-col gap-2 lg:bottom-6 lg:right-6 print:hidden"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
            >
              {toast.tone === 'danger' ? (
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-red-400"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              )}
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
