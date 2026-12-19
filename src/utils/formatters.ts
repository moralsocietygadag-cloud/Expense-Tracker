import type { DateRangePreset } from '../types/expense';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '₹0';
  }
  return inrFormatter.format(amount);
}

/** Compact INR label for chart axes (e.g. ₹1.5L, ₹12k, ₹450). */
export function formatCompactINR(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '₹0';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 10000000) {
    const v = abs / 10000000;
    return `${sign}₹${v.toFixed(v % 1 === 0 ? 0 : 1)}Cr`;
  }
  if (abs >= 99950) {
    const v = abs / 100000;
    return `${sign}₹${v.toFixed(v % 1 === 0 ? 0 : 1)}L`;
  }
  if (abs >= 1000) {
    const v = abs / 1000;
    return `${sign}₹${v.toFixed(v % 1 === 0 ? 0 : 1)}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function isValidISODate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function formatDisplayDate(dateStr: string): string {
  if (!isValidISODate(dateStr)) {
    return dateStr;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return monthKey;
  }
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return monthKey;
  }
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return date.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

export function getDaysInMonth(monthKey: string): number {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return 30;
  }
  const [year, month] = monthKey.split('-').map(Number);
  if (month < 1 || month > 12) return 30;
  return new Date(year, month, 0).getDate();
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return monthKey;
  }
  const [year, month] = monthKey.split('-').map(Number);
  if (month === 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function shiftDaysISO(baseIso: string, deltaDays: number): string {
  if (!isValidISODate(baseIso)) {
    return baseIso;
  }
  const [year, month, day] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPresetDateRange(
  preset: DateRangePreset,
  monthKey: string
): { from: string; to: string; label: string } {
  const today = getTodayISO();
  const currentYear = today.slice(0, 4);

  switch (preset) {
    case '7d':
      return {
        from: shiftDaysISO(today, -6),
        to: today,
        label: 'Last 7 Days',
      };
    case '30d':
      return {
        from: shiftDaysISO(today, -29),
        to: today,
        label: 'Last 30 Days',
      };
    case 'year':
      return {
        from: `${currentYear}-01-01`,
        to: `${currentYear}-12-31`,
        label: `Year ${currentYear}`,
      };
    case 'all':
      return {
        from: '',
        to: '',
        label: 'All Time',
      };
    case 'custom':
    case 'month':
    default: {
      const days = getDaysInMonth(monthKey);
      return {
        from: `${monthKey}-01`,
        to: `${monthKey}-${String(days).padStart(2, '0')}`,
        label: formatMonthLabel(monthKey),
      };
    }
  }
}

export function enumerateDateRange(from: string, to: string, maxDays = 90): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return [];
  }
  if (from > to) return [];
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const startMs = Date.UTC(fy, fm - 1, fd);
  const endMs = Date.UTC(ty, tm - 1, td);
  const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
  if (totalDays <= 0 || totalDays > maxDays) {
    return [];
  }
  const dates: string[] = [];
  for (let i = 0; i < totalDays; i++) {
    dates.push(shiftDaysISO(from, i));
  }
  return dates;
}

export function formatPercentDelta(
  current: number,
  previous: number
): { label: string; direction: 'up' | 'down' | 'flat'; percent: number | null } {
  if (previous <= 0) {
    if (current <= 0) {
      return { label: 'No change', direction: 'flat', percent: 0 };
    }
    return { label: 'New spend', direction: 'up', percent: null };
  }
  const rawPct = ((current - previous) / previous) * 100;
  const rounded = Math.round(Math.abs(rawPct));
  if (rounded === 0) {
    return { label: '0% vs prev', direction: 'flat', percent: 0 };
  }
  if (rawPct > 0) {
    return { label: `+${rounded}%`, direction: 'up', percent: rawPct };
  }
  return { label: `-${rounded}%`, direction: 'down', percent: rawPct };
}
