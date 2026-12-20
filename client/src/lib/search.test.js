import { test, expect } from 'vitest';
import { matchesQuery } from './search.js';

const group = {
  members: [
    { id: 'a', name: 'Asha' },
    { id: 'b', name: 'Bunty Kumar' },
    { id: 'c', name: 'Chintu' },
  ],
};

const dinner = {
  type: 'expense',
  description: 'Shack dinner',
  note: 'Table for six',
  category: 'food',
  amount: 450050,
  paidBy: 'a',
  splits: [
    { memberId: 'a', amount: 225025 },
    { memberId: 'b', amount: 225025 },
  ],
};
const cab = { type: 'expense', description: 'Uber to airport', category: 'travel', amount: 120000, paidBy: 'c', splits: [{ memberId: 'c', amount: 120000 }] };
const payment = { type: 'settlement', from: 'b', to: 'a', amount: 50000, note: '' };

test('matches description, note, category and people, ignoring case', () => {
  expect(matchesQuery(dinner, 'SHACK', group)).toBe(true);
  expect(matchesQuery(dinner, 'six', group)).toBe(true);
  expect(matchesQuery(dinner, 'food', group)).toBe(true);
  expect(matchesQuery(dinner, 'kumar', group)).toBe(true); // someone who shares the bill
  expect(matchesQuery(cab, 'kumar', group)).toBe(false);
});

test('every word has to match', () => {
  expect(matchesQuery(dinner, 'dinner asha', group)).toBe(true);
  expect(matchesQuery(dinner, 'dinner chintu', group)).toBe(false);
});

test('matches amounts, with or without decimals and commas', () => {
  expect(matchesQuery(dinner, '4500', group)).toBe(true); // ₹4,500.50
  expect(matchesQuery(dinner, '4500.50', group)).toBe(true);
  expect(matchesQuery(cab, '1,200', group)).toBe(true);
  expect(matchesQuery(cab, '₹1200', group)).toBe(true);
  expect(matchesQuery(cab, '120', group)).toBe(false); // not a prefix match on the number
});

test('payments match by people and the word "payment"', () => {
  expect(matchesQuery(payment, 'payment', group)).toBe(true);
  expect(matchesQuery(payment, 'bunty asha', group)).toBe(true);
  expect(matchesQuery(payment, '500', group)).toBe(true);
});

test('an empty query matches everything', () => {
  expect(matchesQuery(cab, '   ', group)).toBe(true);
});
