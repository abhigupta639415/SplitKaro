import { fromMinor } from '@shared/money.js';
import { CATEGORIES } from '@shared/index.js';

const categoryLabel = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

/** Quote a cell if it contains a comma, quote or newline. Guards against formula injection in spreadsheets. */
function cell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * One row per expense or payment, oldest first, with a column per person showing
 * their share. Opens cleanly in Excel and Google Sheets.
 */
export function buildCsv(group, expenses, settlements) {
  const members = [...group.members].sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (id) => group.members.find((m) => m.id === id)?.name ?? 'Unknown';
  const header = ['Date', 'Type', 'Description', 'Category', `Amount (${group.currency})`, 'Paid by', 'Paid to', ...members.map((m) => `${m.name}'s share`)];

  const rows = [
    ...expenses
      .filter((e) => !e.deleted)
      .map((e) => {
        const share = Object.fromEntries(e.splits.map((s) => [s.memberId, s.amount]));
        return {
          date: e.date,
          createdAt: e.createdAt,
          cells: [
            e.date,
            'Expense',
            e.description,
            categoryLabel[e.category] ?? 'Other',
            fromMinor(e.amount),
            nameOf(e.paidBy),
            '',
            ...members.map((m) => (share[m.id] ? fromMinor(share[m.id]) : '')),
          ],
        };
      }),
    ...settlements
      .filter((s) => !s.deleted)
      .map((s) => ({
        date: s.date,
        createdAt: s.createdAt,
        cells: [s.date, 'Payment', s.note || 'Settle up', '', fromMinor(s.amount), nameOf(s.from), nameOf(s.to), ...members.map(() => '')],
      })),
  ].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));

  // A BOM makes Excel read ₹ and other non-ASCII names correctly.
  return '\uFEFF' + [header, ...rows.map((r) => r.cells)].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function csvFileName(group) {
  const slug = group.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'group';
  return `SplitKaro-${slug}-${new Date().toLocaleDateString('en-CA')}.csv`;
}

export function downloadCsv(group, expenses, settlements) {
  const blob = new Blob([buildCsv(group, expenses, settlements)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = csvFileName(group);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
