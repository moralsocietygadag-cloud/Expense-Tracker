import { resolveCategoryId } from '../constants/categories';
import { Category, Expense } from '../types/expense';
import { formatDisplayDate, formatINR, formatMonthLabel } from './formatters';

const pdfNumberFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatPdfINR(amount: number): string {
  if (!Number.isFinite(amount)) return 'Rs. 0';
  return `Rs. ${pdfNumberFormatter.format(amount)}`;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const str =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function triggerCsvDownload(filename: string, rows: (string | number)[][]): void {
  const csvContent = rows
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sortByDateDesc(expenses: Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function downloadExpensesCSV(
  expenses: Expense[],
  categories: Category[],
  filename = 'expenses.csv'
): number {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const sorted = sortByDateDesc(expenses);

  const rows: (string | number)[][] = [
    ['Date', 'Expense Name', 'Category', 'Amount (INR)'],
    ...sorted.map((exp) => {
      const catId = resolveCategoryId(exp.categoryId, categoryMap);
      const catName = categoryMap.get(catId)?.name ?? 'Other';
      return [exp.date, exp.name, catName, exp.amount];
    }),
  ];

  triggerCsvDownload(filename, rows);
  return sorted.length;
}

export function downloadMonthlyReportCSV(
  monthKey: string,
  allExpenses: Expense[],
  categories: Category[],
  budgetAmount: number | null
): number {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const monthExpenses = sortByDateDesc(
    allExpenses.filter((e) => e.date.startsWith(monthKey))
  );
  const monthTotal = round2(monthExpenses.reduce((sum, e) => sum + e.amount, 0));

  const catTotals = new Map<string, number>();
  for (const exp of monthExpenses) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    catTotals.set(catId, round2((catTotals.get(catId) ?? 0) + exp.amount));
  }

  const rows: (string | number)[][] = [
    ['Monthly Expense Report', formatMonthLabel(monthKey)],
    ['Total Spent (INR)', monthTotal],
    ['Formatted Total', formatINR(monthTotal)],
    ['Number of Transactions', monthExpenses.length],
  ];

  if (budgetAmount && budgetAmount > 0) {
    rows.push(['Monthly Budget (INR)', budgetAmount]);
    rows.push(['Remaining Budget (INR)', round2(budgetAmount - monthTotal)]);
  }

  rows.push([]);
  rows.push(['Date', 'Expense Name', 'Category', 'Amount (INR)']);
  for (const exp of monthExpenses) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const catName = categoryMap.get(catId)?.name ?? 'Other';
    rows.push([exp.date, exp.name, catName, exp.amount]);
  }

  rows.push([]);
  rows.push(['Category Breakdown', 'Total Spent (INR)']);
  for (const cat of categories) {
    const total = catTotals.get(cat.id) ?? 0;
    if (total > 0) {
      rows.push([cat.name, total]);
    }
  }

  triggerCsvDownload(`monthly-expense-report-${monthKey}.csv`, rows);
  return monthExpenses.length;
}

export function downloadYearlyReportCSV(
  year: string,
  allExpenses: Expense[],
  categories: Category[]
): number {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const yearExpenses = sortByDateDesc(
    allExpenses.filter((e) => e.date.startsWith(`${year}-`))
  );
  const yearTotal = round2(yearExpenses.reduce((sum, e) => sum + e.amount, 0));

  const catTotals = new Map<string, number>();
  const monthTotals = new Map<string, number>();

  for (const exp of yearExpenses) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    catTotals.set(catId, round2((catTotals.get(catId) ?? 0) + exp.amount));
    const mKey = exp.date.slice(0, 7);
    monthTotals.set(mKey, round2((monthTotals.get(mKey) ?? 0) + exp.amount));
  }

  const rows: (string | number)[][] = [
    ['Yearly Expense Report', year],
    ['Total Spent (INR)', yearTotal],
    ['Formatted Total', formatINR(yearTotal)],
    ['Number of Transactions', yearExpenses.length],
    [],
    ['Date', 'Expense Name', 'Category', 'Amount (INR)'],
  ];

  for (const exp of yearExpenses) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const catName = categoryMap.get(catId)?.name ?? 'Other';
    rows.push([exp.date, exp.name, catName, exp.amount]);
  }

  rows.push([]);
  rows.push(['Month', 'Total Spent (INR)']);
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    const total = monthTotals.get(key) ?? 0;
    rows.push([formatMonthLabel(key), total]);
  }

  rows.push([]);
  rows.push(['Category Breakdown', 'Total Spent (INR)']);
  for (const cat of categories) {
    const total = catTotals.get(cat.id) ?? 0;
    if (total > 0) {
      rows.push([cat.name, total]);
    }
  }

  triggerCsvDownload(`yearly-expense-report-${year}.csv`, rows);
  return yearExpenses.length;
}

export function downloadDateRangeReportCSV(options: {
  from: string;
  to: string;
  label: string;
  expenses: Expense[];
  categories: Category[];
  availableBalance?: number | null;
}): number {
  const { from, to, label, expenses, categories, availableBalance } = options;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const sorted = sortByDateDesc(expenses);
  const totalSpent = round2(sorted.reduce((sum, e) => sum + e.amount, 0));

  const catTotals = new Map<string, { total: number; count: number }>();
  for (const exp of sorted) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const prev = catTotals.get(catId) ?? { total: 0, count: 0 };
    catTotals.set(catId, {
      total: round2(prev.total + exp.amount),
      count: prev.count + 1,
    });
  }

  const periodText =
    from && to
      ? `${formatDisplayDate(from)} to ${formatDisplayDate(to)}`
      : from
        ? `From ${formatDisplayDate(from)}`
        : to
          ? `Up to ${formatDisplayDate(to)}`
          : label;

  const rows: (string | number)[][] = [
    ['Financial Expense Statement', label],
    ['Date Range', periodText],
    ['Total Spent (INR)', totalSpent],
    ['Formatted Total', formatINR(totalSpent)],
    ['Transactions', sorted.length],
  ];

  if (typeof availableBalance === 'number' && availableBalance >= 0) {
    rows.push(['Configured Balance / Allocation (INR)', availableBalance]);
    rows.push(['Balance Less Period Spend (INR)', round2(availableBalance - totalSpent)]);
  }

  rows.push([]);
  rows.push(['Category Breakdown', 'Transactions', 'Total Spent (INR)', 'Share (%)']);
  for (const cat of categories) {
    const stat = catTotals.get(cat.id);
    if (stat && stat.total > 0) {
      const share = totalSpent > 0 ? ((stat.total / totalSpent) * 100).toFixed(1) : '0.0';
      rows.push([cat.name, stat.count, stat.total, `${share}%`]);
    }
  }

  rows.push([]);
  rows.push(['Date', 'Expense Name', 'Category', 'Amount (INR)']);
  for (const exp of sorted) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const catName = categoryMap.get(catId)?.name ?? 'Other';
    rows.push([exp.date, exp.name, catName, exp.amount]);
  }

  const safeSlug =
    from && to
      ? `${from}_to_${to}`
      : label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  triggerCsvDownload(`financial-report-${safeSlug || 'custom'}.csv`, rows);
  return sorted.length;
}

export async function downloadFinancialExcelReport(options: {
  title: string;
  periodLabel: string;
  expenses: Expense[];
  categories: Category[];
  totalBudget?: number | null;
  availableBalance?: number | null;
  filename?: string;
}): Promise<number> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const {
    title,
    periodLabel,
    expenses,
    categories,
    totalBudget,
    availableBalance,
    filename,
  } = options;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const sorted = sortByDateDesc(expenses);
  const totalSpent = round2(sorted.reduce((sum, e) => sum + e.amount, 0));

  const catTotals = new Map<string, { total: number; count: number }>();
  for (const exp of sorted) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const prev = catTotals.get(catId) ?? { total: 0, count: 0 };
    catTotals.set(catId, { total: round2(prev.total + exp.amount), count: prev.count + 1 });
  }

  const summaryRows: (string | number)[][] = [
    ['Report', title],
    ['Period', periodLabel],
    ['Generated On', new Date().toLocaleString('en-IN')],
    ['Total Spent (INR)', totalSpent],
    ['Formatted Total', formatINR(totalSpent)],
    ['Transactions', sorted.length],
  ];
  if (typeof totalBudget === 'number' && totalBudget > 0) {
    summaryRows.push(['Monthly Budget (INR)', totalBudget]);
    summaryRows.push(['Remaining Budget (INR)', round2(totalBudget - totalSpent)]);
  }
  if (typeof availableBalance === 'number' && availableBalance >= 0) {
    summaryRows.push(['Configured Balance (INR)', availableBalance]);
    summaryRows.push(['Balance Less Period Spend (INR)', round2(availableBalance - totalSpent)]);
  }

  const categoryRows: (string | number)[][] = [
    ['Category', 'Transactions', 'Total Spent (INR)', 'Share (%)'],
  ];
  for (const cat of categories) {
    const stat = catTotals.get(cat.id);
    if (stat && stat.total > 0) {
      const share = totalSpent > 0 ? Number(((stat.total / totalSpent) * 100).toFixed(1)) : 0;
      categoryRows.push([cat.name, stat.count, stat.total, share]);
    }
  }

  const txRows: (string | number)[][] = [
    ['Date', 'Expense Name', 'Category', 'Amount (INR)'],
    ...sorted.map((exp) => {
      const catId = resolveCategoryId(exp.categoryId, categoryMap);
      const catName = categoryMap.get(catId)?.name ?? 'Other';
      return [exp.date, exp.name, catName, exp.amount];
    }),
  ];

  const toCells = (rows: (string | number)[][], headerRow = false) =>
    rows.map((row, rowIdx) =>
      row.map((val) => {
        if (typeof val === 'number') {
          return {
            value: val,
            type: Number as NumberConstructor,
            fontWeight: headerRow && rowIdx === 0 ? ('bold' as const) : undefined,
          };
        }
        const safeStr = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
        return {
          value: safeStr,
          type: String as StringConstructor,
          fontWeight: headerRow && rowIdx === 0 ? ('bold' as const) : undefined,
        };
      })
    );

  const safeSlug = periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  await writeXlsxFile([
    {
      sheet: 'Summary',
      data: toCells(summaryRows),
      columns: [{ width: 28 }, { width: 30 }],
    },
    {
      sheet: 'Category Breakdown',
      data: toCells(categoryRows, true),
      columns: [{ width: 22 }, { width: 14 }, { width: 18 }, { width: 12 }],
    },
    {
      sheet: 'Transactions',
      data: toCells(txRows, true),
      columns: [{ width: 14 }, { width: 36 }, { width: 18 }, { width: 16 }],
    },
  ]).toFile(filename ?? `expense-report-${safeSlug || 'statement'}.xlsx`);

  return sorted.length;
}

export async function downloadFinancialPdfReport(options: {
  title: string;
  periodLabel: string;
  accountLabel?: string;
  expenses: Expense[];
  categories: Category[];
  totalBudget?: number | null;
  filename?: string;
}): Promise<number> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const {
    title,
    periodLabel,
    accountLabel,
    expenses,
    categories,
    totalBudget,
    filename,
  } = options;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const sorted = sortByDateDesc(expenses);
  const totalSpent = round2(sorted.reduce((sum, e) => sum + e.amount, 0));

  const catTotals = new Map<string, { total: number; count: number }>();
  for (const exp of sorted) {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const prev = catTotals.get(catId) ?? { total: 0, count: 0 };
    catTotals.set(catId, { total: round2(prev.total + exp.amount), count: prev.count + 1 });
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Personal Expense Tracker', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${title}  |  ${periodLabel}`, 14, 20);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  const metaY = 36;
  const metaParts = [
    `Total Spent: ${formatPdfINR(totalSpent)}`,
    `Transactions: ${sorted.length}`,
  ];
  if (typeof totalBudget === 'number' && totalBudget > 0) {
    metaParts.push(`Budget: ${formatPdfINR(totalBudget)}`);
    metaParts.push(`Remaining: ${formatPdfINR(round2(totalBudget - totalSpent))}`);
  }
  doc.text(metaParts.join('   |   '), 14, metaY);
  if (accountLabel) {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8.5);
    doc.text(`Account: ${accountLabel}`, 14, metaY + 6);
  }

  const catBody = categories
    .map((cat) => {
      const stat = catTotals.get(cat.id);
      if (!stat || stat.total <= 0) return null;
      const pct = totalSpent > 0 ? ((stat.total / totalSpent) * 100).toFixed(1) : '0.0';
      return [cat.name, String(stat.count), `${pct}%`, formatPdfINR(stat.total)];
    })
    .filter((row): row is string[] => row !== null);

  let nextY = accountLabel ? 48 : 42;
  if (catBody.length > 0) {
    autoTable(doc, {
      startY: nextY,
      head: [['Category', 'Entries', 'Share', 'Total (INR)']],
      body: catBody,
      theme: 'striped',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });
    const lastTable = (doc as unknown as { lastAutoTable?: { finalY: number } })
      .lastAutoTable;
    nextY = (lastTable?.finalY ?? nextY) + 8;
  }

  const txBody = sorted.map((exp) => {
    const catId = resolveCategoryId(exp.categoryId, categoryMap);
    const catName = categoryMap.get(catId)?.name ?? 'Other';
    return [
      formatDisplayDate(exp.date),
      exp.name,
      catName,
      formatPdfINR(exp.amount),
    ];
  });

  autoTable(doc, {
    startY: nextY,
    head: [['Date', 'Expense Name', 'Category', 'Amount (INR)']],
    body: txBody,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      3: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  const safeSlug = periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(filename ?? `expense-statement-${safeSlug || 'report'}.pdf`);
  return sorted.length;
}
