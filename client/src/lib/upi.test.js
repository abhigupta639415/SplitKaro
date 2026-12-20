import { test, expect } from 'vitest';
import { upiLink } from './upi.js';
import { UPI_PATTERN, normalizeUpi } from '@shared/index.js';

test('builds a UPI pay link with a two-decimal amount', () => {
  expect(upiLink({ upi: 'asha.g@okaxis', name: 'Asha G', amount: 135050, note: 'Goa Trip via SplitKaro' })).toBe(
    'upi://pay?pa=asha.g%40okaxis&pn=Asha%20G&am=1350.50&cu=INR&tn=Goa%20Trip%20via%20SplitKaro'
  );
  expect(upiLink({ upi: '9876543210@ybl', name: 'B', amount: 90000 })).toBe('upi://pay?pa=9876543210%40ybl&pn=B&am=900.00&cu=INR');
});

test('recognises real-looking UPI IDs', () => {
  for (const ok of ['asha.g@okaxis', '9876543210@ybl', 'bunty-k@paytm', 'c_1@oksbi']) expect(UPI_PATTERN.test(ok)).toBe(true);
  for (const bad of ['asha', '@okaxis', 'asha@', 'asha@ok axis', 'a@1bank', 'asha@okaxis.com']) expect(UPI_PATTERN.test(bad)).toBe(false);
  expect(normalizeUpi('  Asha.G@OkAxis ')).toBe('asha.g@okaxis');
});
