import { DEFAULT_CATEGORIES } from '../constants/categories';
import { Category, MonthlyBudgetMap } from '../types/expense';

const STORAGE_KEYS = {
  categories: 'pet_inr_categories_v1',
  budgets: 'pet_inr_budgets_v1',
  balance: 'pet_inr_balance_v1',
  migrated: 'pet_inr_migrated_v1',
};

export function hasMigratedToDb(userId: string): boolean {
  try {
    return window.localStorage.getItem(getScopedKey(STORAGE_KEYS.migrated, userId)) === '1';
  } catch {
    return true;
  }
}

export function markMigratedToDb(userId: string): void {
  try {
    window.localStorage.setItem(getScopedKey(STORAGE_KEYS.migrated, userId), '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedUserPreferences(userId: string): void {
  try {
    window.localStorage.removeItem(getScopedKey(STORAGE_KEYS.categories, userId));
    window.localStorage.removeItem(getScopedKey(STORAGE_KEYS.budgets, userId));
    window.localStorage.removeItem(getScopedKey(STORAGE_KEYS.balance, userId));
  } catch {
    // Ignore storage errors gracefully
  }
}

function getScopedKey(baseKey: string, userId?: string): string {
  return userId ? `${baseKey}_${userId}` : baseKey;
}

export function loadCategories(userId?: string): Category[] {
  try {
    const raw = window.localStorage.getItem(
      getScopedKey(STORAGE_KEYS.categories, userId)
    );
    if (!raw) return DEFAULT_CATEGORIES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_CATEGORIES;
    }
    const valid = parsed.filter(
      (item): item is Category =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.color === 'string'
    );

    const defaultNames = new Set(
      DEFAULT_CATEGORIES.map((c) => c.name.toLowerCase())
    );
    const defaultIds = new Set(DEFAULT_CATEGORIES.map((c) => c.id));

    const customCategories = valid.filter(
      (item) =>
        !item.isDefault &&
        !defaultIds.has(item.id) &&
        !defaultNames.has(item.name.toLowerCase())
    );

    return [...DEFAULT_CATEGORIES, ...customCategories];
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

export function saveCategories(categories: Category[], userId?: string): void {
  try {
    window.localStorage.setItem(
      getScopedKey(STORAGE_KEYS.categories, userId),
      JSON.stringify(categories)
    );
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadBudgets(userId?: string): MonthlyBudgetMap {
  try {
    const raw = window.localStorage.getItem(
      getScopedKey(STORAGE_KEYS.budgets, userId)
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: MonthlyBudgetMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBudgets(budgets: MonthlyBudgetMap, userId?: string): void {
  try {
    window.localStorage.setItem(
      getScopedKey(STORAGE_KEYS.budgets, userId),
      JSON.stringify(budgets)
    );
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadBalance(userId?: string): number | null {
  try {
    const raw = window.localStorage.getItem(
      getScopedKey(STORAGE_KEYS.balance, userId)
    );
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return null;
    }
    return Math.round(parsed * 100) / 100;
  } catch {
    return null;
  }
}

export function saveBalance(amount: number | null, userId?: string): void {
  try {
    const key = getScopedKey(STORAGE_KEYS.balance, userId);
    if (amount === null || !Number.isFinite(amount) || amount < 0) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, String(Math.round(amount * 100) / 100));
  } catch {
    // Ignore quota errors gracefully
  }
}
