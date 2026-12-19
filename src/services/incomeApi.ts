import { Income } from '../types/expense';
import { apiFetch, MUTATION_HEADERS, parseJsonResponse } from './apiClient';

export interface IncomePayload {
  source: string;
  amount: number;
  category: string;
  date: string;
  accountId?: string | null;
}

export async function fetchIncomesFromDb(range?: {
  from?: string;
  to?: string;
}): Promise<Income[]> {
  const params = new URLSearchParams();
  if (range?.from) params.set('from', range.from);
  if (range?.to) params.set('to', range.to);
  const query = params.toString();
  const response = await apiFetch(query ? `/api/incomes?${query}` : '/api/incomes', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ incomes: Income[] }>(response);
  return Array.isArray(data.incomes) ? data.incomes : [];
}

export async function createIncomeInDb(payload: IncomePayload): Promise<Income> {
  const response = await apiFetch('/api/incomes', {
    method: 'POST',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ income: Income }>(response);
  return data.income;
}

export async function updateIncomeInDb(
  id: string,
  payload: IncomePayload
): Promise<Income> {
  const response = await apiFetch(`/api/incomes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ income: Income }>(response);
  return data.income;
}

export async function deleteIncomeFromDb(id: string): Promise<string> {
  const response = await apiFetch(`/api/incomes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}
