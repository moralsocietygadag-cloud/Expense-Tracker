import {
  Expense,
  FinancialGoal,
  Income,
  LoanItem,
  RecurringFrequency,
  RecurringItem,
  RecurringKind,
} from '../types/expense';
import { MUTATION_HEADERS, parseJsonResponse } from './apiClient';

export interface RecurringPayload {
  kind: RecurringKind;
  title: string;
  amount: number;
  category: string;
  frequency: RecurringFrequency;
  nextDueDate: string;
  accountId?: string | null;
  autoLog?: boolean;
  isActive?: boolean;
}

export interface GoalPayload {
  title: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string | null;
}

export interface LoanPayload {
  title: string;
  lender?: string;
  principal: number;
  interestRate: number;
  emiAmount: number;
  remainingBalance: number;
  tenureMonths: number;
  paidEmis: number;
  nextDueDate?: string | null;
  accountId?: string | null;
}

const DELETE_HEADERS = {
  Accept: 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

// --- Recurring Transactions & Bill Reminders ---

export async function fetchRecurringFromDb(): Promise<RecurringItem[]> {
  const response = await fetch('/api/recurring', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ recurringItems: RecurringItem[] }>(
    response
  );
  return Array.isArray(data.recurringItems) ? data.recurringItems : [];
}

export async function createRecurringInDb(
  payload: RecurringPayload
): Promise<RecurringItem> {
  const response = await fetch('/api/recurring', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ recurringItem: RecurringItem }>(
    response
  );
  return data.recurringItem;
}

export async function updateRecurringInDb(
  id: string,
  payload: RecurringPayload
): Promise<RecurringItem> {
  const response = await fetch(`/api/recurring/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ recurringItem: RecurringItem }>(
    response
  );
  return data.recurringItem;
}

export async function processRecurringInDb(
  id: string,
  date?: string
): Promise<{
  recurringItem: RecurringItem;
  createdExpense: Expense | null;
  createdIncome: Income | null;
}> {
  const response = await fetch(
    `/api/recurring/${encodeURIComponent(id)}/process`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: MUTATION_HEADERS,
      body: JSON.stringify(date ? { date } : {}),
    }
  );
  return parseJsonResponse<{
    recurringItem: RecurringItem;
    createdExpense: Expense | null;
    createdIncome: Income | null;
  }>(response);
}

export async function deleteRecurringFromDb(id: string): Promise<string> {
  const response = await fetch(`/api/recurring/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: DELETE_HEADERS,
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}

// --- Financial Goals ---

export async function fetchGoalsFromDb(): Promise<FinancialGoal[]> {
  const response = await fetch('/api/goals', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ goals: FinancialGoal[] }>(response);
  return Array.isArray(data.goals) ? data.goals : [];
}

export async function createGoalInDb(
  payload: GoalPayload
): Promise<FinancialGoal> {
  const response = await fetch('/api/goals', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ goal: FinancialGoal }>(response);
  return data.goal;
}

export async function updateGoalInDb(
  id: string,
  payload: GoalPayload
): Promise<FinancialGoal> {
  const response = await fetch(`/api/goals/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ goal: FinancialGoal }>(response);
  return data.goal;
}

export async function contributeGoalInDb(
  id: string,
  amount: number
): Promise<FinancialGoal> {
  const response = await fetch(`/api/goals/${encodeURIComponent(id)}/contribute`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ amount }),
  });
  const data = await parseJsonResponse<{ goal: FinancialGoal }>(response);
  return data.goal;
}

export async function deleteGoalFromDb(id: string): Promise<string> {
  const response = await fetch(`/api/goals/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: DELETE_HEADERS,
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}

// --- Loans & EMIs ---

export async function fetchLoansFromDb(): Promise<LoanItem[]> {
  const response = await fetch('/api/loans', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ loans: LoanItem[] }>(response);
  return Array.isArray(data.loans) ? data.loans : [];
}

export async function createLoanInDb(payload: LoanPayload): Promise<LoanItem> {
  const response = await fetch('/api/loans', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ loan: LoanItem }>(response);
  return data.loan;
}

export async function updateLoanInDb(
  id: string,
  payload: LoanPayload
): Promise<LoanItem> {
  const response = await fetch(`/api/loans/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ loan: LoanItem }>(response);
  return data.loan;
}

export async function payLoanEmiInDb(
  id: string,
  options?: { date?: string; logAsExpense?: boolean }
): Promise<{ loan: LoanItem; createdExpense: Expense | null }> {
  const response = await fetch(`/api/loans/${encodeURIComponent(id)}/pay-emi`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(options ?? {}),
  });
  return parseJsonResponse<{ loan: LoanItem; createdExpense: Expense | null }>(
    response
  );
}

export async function deleteLoanFromDb(id: string): Promise<string> {
  const response = await fetch(`/api/loans/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: DELETE_HEADERS,
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}
