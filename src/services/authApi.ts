import { AuthUser } from '../types/expense';

export interface RegisterResult {
  user: AuthUser | null;
  requiresEmailConfirmation: boolean;
  message?: string;
}

async function parseAuthJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  let data: unknown = null;

  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    if (!response.ok) {
      throw new Error(text || `Request failed with status ${response.status}`);
    }
    throw new Error('Unexpected response format from server.');
  }

  if (!response.ok) {
    const message =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

const MUTATION_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
};

export async function getSessionUser(): Promise<AuthUser | null> {
  const response = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await parseAuthJson<{ user: AuthUser | null }>(response);
  return data.user ?? null;
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthUser> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ email, password }),
  });
  const data = await parseAuthJson<{ user: AuthUser }>(response);
  return data.user;
}

export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<RegisterResult> {
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ fullName, email, password }),
  });
  return parseAuthJson<RegisterResult>(response);
}

export async function logoutSession(): Promise<void> {
  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
  });
  await parseAuthJson<{ ok: boolean }>(response);
}

export async function requestPasswordReset(email: string): Promise<string> {
  const response = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ email }),
  });
  const data = await parseAuthJson<{ message: string }>(response);
  return data.message;
}

export async function completePasswordReset(payload: {
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  newPassword: string;
}): Promise<string> {
  const response = await fetch('/api/auth/reset-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify(payload),
  });
  const data = await parseAuthJson<{ message: string }>(response);
  return data.message;
}

export async function resendConfirmationEmail(email: string): Promise<string> {
  const response = await fetch('/api/auth/resend-confirmation', {
    method: 'POST',
    credentials: 'same-origin',
    headers: MUTATION_HEADERS,
    body: JSON.stringify({ email }),
  });
  const data = await parseAuthJson<{ message: string }>(response);
  return data.message;
}

