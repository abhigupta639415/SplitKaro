import 'fake-indexeddb/auto';
import { test, expect } from 'vitest';
import { createDb } from './db.js';
import { createGroup, saveExpense, deleteExpense, restoreDeleted, saveSettlement, deleteSettlement } from './data.js';
import { mergeRecord } from '@shared/merge.js';

test('undo brings an expense back as a fresh copy, so sticky deletes elsewhere cannot swallow it', async () => {
  const db = createDb('undo-test');
  const gid = await createGroup(db, { name: 'Flat', emoji: '🏠', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
  const g = await db.groups.get(gid);
  const [a, b] = g.members;
  const id = await saveExpense(db, {
    groupId: gid, description: 'Wifi', amount: 100000, paidBy: a.id, splitType: 'equal', category: 'bills',
    splits: [{ memberId: a.id, amount: 50000 }, { memberId: b.id, amount: 50000 }],
  });
  await deleteExpense(db, id);
  const newId = await restoreDeleted(db, 'expense', id);

  const original = await db.expenses.get(id);
  const restored = await db.expenses.get(newId);
  expect(newId).not.toBe(id);
  expect(original.deleted).toBe(true);
  expect(restored.deleted).toBe(false);
  expect(restored.dirty).toBe(1);
  expect({ ...restored, id, updatedAt: 0, dirty: 0, deleted: true }).toEqual({ ...original, updatedAt: 0, dirty: 0 });
  // Another phone that already saw the delete keeps it deleted, and still gets the copy.
  expect(mergeRecord(original, { ...original, deleted: false, updatedAt: Date.now() + 1 }).deleted).toBe(true);

  const sid = await saveSettlement(db, { groupId: gid, from: b.id, to: a.id, amount: 50000 });
  await deleteSettlement(db, sid);
  const sNew = await restoreDeleted(db, 'settlement', sid);
  expect((await db.settlements.get(sNew)).amount).toBe(50000);
  expect(await restoreDeleted(db, 'expense', 'missing')).toBeNull();
});
