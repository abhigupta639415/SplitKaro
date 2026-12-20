import { test, expect } from 'vitest';
import { settleUpText, whatsappLink } from './summary.js';

const group = {
  name: 'Goa Trip',
  emoji: '🏖️',
  currency: 'INR',
  code: 'H8CGTE',
  members: [
    { id: 'a', name: 'Asha' },
    { id: 'b', name: 'Bunty' },
    { id: 'c', name: 'Chintu' },
  ],
};

test('lists each payment with real names and the join link', () => {
  const text = settleUpText(
    group,
    [
      { from: 'b', to: 'a', amount: 241250 },
      { from: 'c', to: 'a', amount: 100000 },
    ],
    1295000,
    'https://splitkaro.example'
  );
  expect(text).toBe(
    [
      '🏖️ Goa Trip: settle up',
      'Total spent: ₹12,950',
      '',
      '2 payments clear everything:',
      '• Bunty pays Asha ₹2,412.50',
      '• Chintu pays Asha ₹1,000',
      '',
      'See the details in SplitKaro: https://splitkaro.example/join/H8CGTE',
    ].join('\n')
  );
});

test('handles a settled group and a group that was never shared', () => {
  const text = settleUpText({ ...group, code: undefined }, [], 50000, 'https://x');
  expect(text).toContain('Everyone is square');
  expect(text).not.toContain('join');
});

test('WhatsApp link encodes the text', () => {
  expect(whatsappLink('a & b\n₹5')).toBe('https://wa.me/?text=a%20%26%20b%0A%E2%82%B95');
});
