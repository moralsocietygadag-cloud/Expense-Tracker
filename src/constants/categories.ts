import { Category } from '../types/expense';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food', name: 'Food', color: '#0F766E', isDefault: true },
  { id: 'petrol', name: 'Petrol', color: '#EA580C', isDefault: true },
  { id: 'transportation', name: 'Transportation', color: '#0284C7', isDefault: true },
  { id: 'shopping', name: 'Shopping', color: '#7C3AED', isDefault: true },
  { id: 'entertainment', name: 'Entertainment', color: '#DB2777', isDefault: true },
  { id: 'education', name: 'Education', color: '#4F46E5', isDefault: true },
  { id: 'healthcare', name: 'Healthcare', color: '#DC2626', isDefault: true },
  { id: 'rent', name: 'Rent', color: '#0D9488', isDefault: true },
  { id: 'electricity', name: 'Electricity', color: '#D97706', isDefault: true },
  { id: 'other', name: 'Other', color: '#475569', isDefault: true },
];

export const LEGACY_CATEGORY_ID_MAP: Record<string, string> = {
  transport: 'transportation',
  health: 'healthcare',
  groceries: 'food',
  bills: 'electricity',
};

export function resolveCategoryId(
  categoryId: string,
  categoryMap: Map<string, Category>
): string {
  if (categoryMap.has(categoryId)) return categoryId;
  const mapped = LEGACY_CATEGORY_ID_MAP[categoryId];
  if (mapped && categoryMap.has(mapped)) return mapped;
  return 'other';
}

export const CATEGORY_COLOR_OPTIONS: { label: string; value: string }[] = [
  { label: 'Teal', value: '#0F766E' },
  { label: 'Green', value: '#16A34A' },
  { label: 'Blue', value: '#0284C7' },
  { label: 'Indigo', value: '#4F46E5' },
  { label: 'Violet', value: '#7C3AED' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Orange', value: '#EA580C' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Rose', value: '#DB2777' },
  { label: 'Slate', value: '#475569' },
];
