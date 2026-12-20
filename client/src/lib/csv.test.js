import { test, expect } from 'vitest';
import { buildCsv, csvFileName } from './csv.js';

const group = {
  name: 'Goa Trip 🏖️',
  currency: 'INR',
  members: [
    { id: 'b', name: 'Bunty' },
    { id: 'a', name: 'Asha' },
  ],
};

const expenses = [
  {
    id: 'e2',
    date: '2026-12-21',
    createdAt: 2,
    description: 'Dinner, with "dessert"',
    category: 'food',
    amount: 100050,
    paidBy: 'a',
    splits: [
      { memberId: 'a', amount: 50025 },
      { memberId: 'b', amount: 50025 },
    ],
  },
  {
    id: 'e1',
    date: '2026-12-20',
    createdAt: 1,
    description: '=HYPERLINK("x")',
    category: 'travel',
    amount: 900,
    paidBy: 'b',
    splits: [{ memberId: 'b', amount: 900 }],
  },
  { id: 'gone', date: '2026-12-20', createdAt: 0, description: 'Deleted', category: 'fun', amount: 1, paidBy: 'a', splits: [], deleted: true },
];

const settlements = [{ id: 's1', date: '2026-12-22', createdAt: 3, from: 'b', to: 'a', amount: 50025, note: '' }];

test('builds a spreadsheet-friendly CSV', () => {
  const csv = buildCsv(group, expenses, settlements);
  expect(csv.startsWith('\uFEFF')).toBe(true);
  const lines = csv.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe("Date,Type,Description,Category,Amount (INR),Paid by,Paid to,Asha's share,Bunty's share");
  // Oldest first, deleted rows left out, formulas neutralised.
  expect(lines[1]).toBe(`2026-12-20,Expense,"'=HYPERLINK(""x"")",Travel,9,Bunty,,,9`);
  expect(lines[2]).toBe('2026-12-21,Expense,"Dinner, with ""dessert""",Food,1000.50,Asha,,500.25,500.25');
  expect(lines[3]).toBe('2026-12-22,Payment,Settle up,,500.25,Bunty,Asha,,');
  expect(lines).toHaveLength(4);
});

test('file name is safe and dated', () => {
  expect(csvFileName(group)).toMatch(/^SplitKaro-Goa-Trip-\d{4}-\d{2}-\d{2}\.csv$/);
});
