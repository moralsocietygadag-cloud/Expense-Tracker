import { BudgetRecord } from '../types/expense';
import { MUTATION_HEADERS, parseJsonResponse } from './apiClient';

export const MONTHLY_BUDGET_CATEGORY_KEY = '__monthly__';

export async function fetchBudgetsFromDb(): Promise<BudgetRecord[]> {
  const response = await fetch('/api/budgets', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ budgets: BudgetRecord[] }>(response);
  return Array.isArray(data.budgets) ? data.budgets : [];
}

export async function upsertBudgetInDb(payload: {
  monthKey: string;
  categoryId?: string;
  amount: number;
}): Promise<BudgetRecord> {
  const response = await fetch('/api/budgets', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({
      monthKey: payload.monthKey,
      categoryId: payload.categoryId ?? MONTHLY_BUDGET_CATEGORY_KEY,
      amount: payload.amount,
    }),
  });
  const data = await parseJsonResponse<{ budget: BudgetRecord }>(response);
  return data.budget;
}

export async function deleteBudgetFromDb(payload: {
  monthKey: string;
  categoryId?: string;
}): Promise<void> {
  const params = new URLSearchParams({
    monthKey: payload.monthKey,
    categoryId: payload.categoryId ?? MONTHLY_BUDGET_CATEGORY_KEY,
  });
  const response = await fetch(`/api/budgets?${params.toString()}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  await parseJsonResponse<{ ok: boolean }>(response);
}
