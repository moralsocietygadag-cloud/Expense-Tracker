import { AccountType, FinancialAccount } from '../types/expense';
import { apiFetch, MUTATION_HEADERS, parseJsonResponse } from './apiClient';

export interface AccountPayload {
  name: string;
  accountType: AccountType;
  openingBalance: number;
  creditLimit?: number | null;
  billingDay?: number | null;
  dueDay?: number | null;
}

export async function fetchAccountsFromDb(): Promise<FinancialAccount[]> {
  const response = await apiFetch('/api/accounts', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonResponse<{ accounts: FinancialAccount[] }>(
    response
  );
  return Array.isArray(data.accounts) ? data.accounts : [];
}

export async function createAccountInDb(
  payload: AccountPayload
): Promise<FinancialAccount> {
  const response = await apiFetch('/api/accounts', {
    method: 'POST',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ account: FinancialAccount }>(response);
  return data.account;
}

export async function updateAccountInDb(
  id: string,
  payload: AccountPayload
): Promise<FinancialAccount> {
  const response = await apiFetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ account: FinancialAccount }>(response);
  return data.account;
}

export async function deleteAccountFromDb(id: string): Promise<string> {
  const response = await apiFetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  const data = await parseJsonResponse<{ deletedId: string }>(response);
  return data.deletedId;
}
