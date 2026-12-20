import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toMinor,
  fromMinor,
  formatMoney,
  allocate,
  computeSplits,
  computeBalances,
  simplifyDebts,
  mergeRecord,
  mergeGroup,
  newId,
  ID_PATTERN,
  normalizeCode,
} from './index.js';

test('toMinor parses rupee input safely', () => {
  assert.equal(toMinor('1,234.5'), 123450);
  assert.equal(toMinor('₹ 99'), 9900);
  assert.equal(toMinor('0.1'), 10);
  assert.equal(toMinor('.75'), 75);
  assert.equal(toMinor(12.34), 1234);
  assert.ok(Number.isNaN(toMinor('12.345')));
  assert.ok(Number.isNaN(toMinor('-5')));
  assert.ok(Number.isNaN(toMinor('abc')));
  assert.ok(Number.isNaN(toMinor('')));
});

test('fromMinor and formatMoney', () => {
  assert.equal(fromMinor(12345), '123.45');
  assert.equal(fromMinor(9900), '99');
  assert.equal(fromMinor(5), '0.05');
  assert.equal(formatMoney(123450), '₹1,234.50');
  assert.equal(formatMoney(10000000), '₹1,00,000'); // Indian digit grouping
  assert.equal(formatMoney(-500, 'INR', { absolute: true }), '₹5');
});

test('allocate always adds up to the total', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(1000, [3333, 3333, 3334]), [333, 333, 334]);
  for (let amount = 1; amount < 500; amount += 7) {
    const parts = allocate(amount, [5, 3, 2, 7]);
    assert.equal(
      parts.reduce((a, b) => a + b, 0),
      amount
    );
  }
  assert.throws(() => allocate(100, [0, 0]));
});

test('equal split shares the leftover paisa deterministically', () => {
  const { splits, error } = computeSplits(10000, 'equal', [{ memberId: 'a' }, { memberId: 'b' }, { memberId: 'c' }]);
  assert.equal(error, null);
  assert.deepEqual(
    splits.map((s) => s.amount),
    [3334, 3333, 3333]
  );
});

test('exact split must match the total', () => {
  const ok = computeSplits(1000, 'exact', [
    { memberId: 'a', value: 600 },
    { memberId: 'b', value: 400 },
    { memberId: 'c', value: 0 },
  ]);
  assert.equal(ok.error, null);
  assert.equal(ok.splits.length, 2, 'people with 0 are left out');

  const short = computeSplits(1000, 'exact', [{ memberId: 'a', value: 600 }]);
  assert.match(short.error, /left to assign/);
  const over = computeSplits(1000, 'exact', [{ memberId: 'a', value: 1600 }]);
  assert.match(over.error, /more than the total/);
});

test('percent split needs 100% and handles thirds', () => {
  const thirds = computeSplits(10000, 'percent', [
    { memberId: 'a', value: 33.33 },
    { memberId: 'b', value: 33.33 },
    { memberId: 'c', value: 33.34 },
  ]);
  assert.equal(thirds.error, null);
  assert.equal(
    thirds.splits.reduce((a, s) => a + s.amount, 0),
    10000
  );
  assert.match(computeSplits(100, 'percent', [{ memberId: 'a', value: 50 }]).error, /not 100%/);
});

test('shares split weights people', () => {
  const { splits } = computeSplits(9000, 'shares', [
    { memberId: 'couple', value: 2 },
    { memberId: 'single', value: 1 },
  ]);
  assert.deepEqual(
    splits.map((s) => s.amount),
    [6000, 3000]
  );
});

test('rejects bad input', () => {
  assert.ok(computeSplits(0, 'equal', [{ memberId: 'a' }]).error);
  assert.ok(computeSplits(100, 'equal', []).error);
  assert.ok(computeSplits(100, 'shares', [{ memberId: 'a', value: -1 }]).error);
  assert.ok(computeSplits(100, 'nope', [{ memberId: 'a', value: 1 }]).error);
});

test('balances add up to zero and settle in at most n-1 payments', () => {
  const members = ['asha', 'bunty', 'chintu', 'dolly'];
  const expenses = [
    { paidBy: 'asha', amount: 4000, splits: members.map((m) => ({ memberId: m, amount: 1000 })) },
    {
      paidBy: 'bunty',
      amount: 900,
      splits: [
        { memberId: 'chintu', amount: 450 },
        { memberId: 'dolly', amount: 450 },
      ],
    },
    { paidBy: 'dolly', amount: 50000, deleted: true, splits: [{ memberId: 'asha', amount: 50000 }] },
  ];
  const settlements = [{ from: 'chintu', to: 'asha', amount: 500 }];
  const bal = computeBalances(members, expenses, settlements);
  assert.deepEqual(bal, { asha: 2500, bunty: -100, chintu: -950, dolly: -1450 });
  assert.equal(
    Object.values(bal).reduce((a, b) => a + b, 0),
    0
  );

  const payments = simplifyDebts(bal);
  assert.ok(payments.length <= members.length - 1);
  // Applying the suggested payments must leave everyone square.
  const after = computeBalances(members, expenses, [...settlements, ...payments]);
  assert.ok(Object.values(after).every((v) => v === 0));
});

test('settle-up handles many people', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `m${i}`);
  const bal = Object.fromEntries(ids.map((id) => [id, 0]));
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647);
  for (let k = 0; k < 40; k++) {
    const payer = ids[rand() % ids.length];
    const ower = ids[rand() % ids.length];
    const amt = (rand() % 100000) + 1;
    bal[payer] += amt;
    bal[ower] -= amt;
  }
  const payments = simplifyDebts(bal);
  for (const p of payments) {
    bal[p.from] += p.amount;
    bal[p.to] -= p.amount;
    assert.ok(p.amount > 0);
  }
  assert.ok(Object.values(bal).every((v) => v === 0));
  assert.ok(payments.length <= ids.length - 1);
});

test('mergeRecord: newest wins, deletes are sticky', () => {
  const a = { id: 'x', updatedAt: 1, description: 'old' };
  const b = { id: 'x', updatedAt: 2, description: 'new' };
  assert.equal(mergeRecord(a, b), b);
  assert.equal(mergeRecord(b, a), b);
  const del = { ...a, deleted: true };
  assert.equal(mergeRecord(del, b), del, 'a later edit does not bring back a deleted record');
  assert.equal(mergeRecord(b, del), del);
  assert.equal(mergeRecord(undefined, a), a);
});

test('mergeGroup keeps members added on two offline devices', () => {
  const base = { id: 'g', name: 'Goa', updatedAt: 10, members: [{ id: 'm1', name: 'Asha', updatedAt: 10 }] };
  const phone = {
    ...base,
    updatedAt: 20,
    members: [...base.members, { id: 'm2', name: 'Bunty', updatedAt: 20 }],
  };
  const laptop = {
    ...base,
    name: 'Goa 2026',
    updatedAt: 30,
    members: [
      { id: 'm1', name: 'Asha G', updatedAt: 30 },
      { id: 'm3', name: 'Chintu', updatedAt: 30 },
    ],
  };
  const m1 = mergeGroup(phone, laptop);
  const m2 = mergeGroup(laptop, phone);
  assert.deepEqual(new Set(m1.members.map((m) => m.id)), new Set(['m1', 'm2', 'm3']));
  assert.equal(m1.name, 'Goa 2026');
  assert.equal(m1.members.find((m) => m.id === 'm1').name, 'Asha G');
  // Both orders converge on the same content.
  const norm = (g) => ({ ...g, members: [...g.members].sort((x, y) => x.id.localeCompare(y.id)) });
  assert.deepEqual(norm(m1), norm(m2));
});

test('ids and codes', () => {
  const ids = new Set(Array.from({ length: 1000 }, newId));
  assert.equal(ids.size, 1000);
  for (const id of ids) assert.match(id, ID_PATTERN);
  assert.equal(normalizeCode(' ab-c 23x '), 'ABC23X');
});
