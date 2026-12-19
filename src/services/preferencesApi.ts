import { Category } from '../types/expense';
import { MUTATION_HEADERS, parseJsonResponse } from './apiClient';

const DELETE_HEADERS = {
  Accept: 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

export async function fetchCustomCategoriesFromDb(): Promise<Category[]> {
  const response = await fetch('/api/categories', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ categories: Category[] }>(response);
  return Array.isArray(data.categories) ? data.categories : [];
}

export async function upsertCustomCategoryInDb(payload: {
  id?: string;
  name: string;
  color: string;
}): Promise<Category> {
  const response = await fetch('/api/categories', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ category: Category }>(response);
  return data.category;
}

export async function deleteCustomCategoryFromDb(id: string): Promise<string> {
  const response = await fetch(`/api/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: DELETE_HEADERS,
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}

export async function fetchAvailableBalanceFromDb(): Promise<number | null> {
  const response = await fetch('/api/profile/balance', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ availableBalance: number | null }>(
    response
  );
  return typeof data.availableBalance === 'number'
    ? data.availableBalance
    : null;
}

export async function saveAvailableBalanceInDb(
  amount: number | null
): Promise<number | null> {
  const response = await fetch('/api/profile/balance', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ amount }),
  });
  const data = await parseJsonResponse<{ availableBalance: number | null }>(
    response
  );
  return typeof data.availableBalance === 'number'
    ? data.availableBalance
    : null;
}
