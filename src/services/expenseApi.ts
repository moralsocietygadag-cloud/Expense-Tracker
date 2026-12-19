import { Expense } from '../types/expense';
import {
  MUTATION_HEADERS,
  parseJsonResponse,
  UnauthorizedError,
} from './apiClient';

export { UnauthorizedError };

export interface ExpensePayload {
  name: string;
  amount: number;
  categoryId: string;
  date: string;
  accountId?: string | null;
}

export async function fetchExpensesFromDb(range?: {
  from?: string;
  to?: string;
}): Promise<Expense[]> {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const query = params.toString();
  const response = await fetch(query ? `/api/expenses?${query}` : '/api/expenses', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ expenses: Expense[] }>(response);
  return Array.isArray(data.expenses) ? data.expenses : [];
}

export async function createExpenseInDb(
  payload: ExpensePayload
): Promise<Expense> {
  const response = await fetch('/api/expenses', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ expense: Expense }>(response);
  return data.expense;
}

export async function updateExpenseInDb(
  id: string,
  payload: ExpensePayload
): Promise<Expense> {
  const response = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ expense: Expense }>(response);
  return data.expense;
}

export async function deleteExpenseFromDb(id: string): Promise<string> {
  const response = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}

export async function reassignExpenseCategoryInDb(
  fromCategoryId: string,
  toCategoryId: string
): Promise<number> {
  const response = await fetch('/api/expenses/reassign-category', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ fromCategoryId, toCategoryId }),
  });
  const data = await parseJsonResponse<{ updatedCount: number }>(response);
  return typeof data.updatedCount === 'number' ? data.updatedCount : 0;
}
