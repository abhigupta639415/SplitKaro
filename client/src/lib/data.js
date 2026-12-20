import { newId } from '@shared/index.js';
import { setMeta } from './db.js';

// Every function here writes to the local database only. The sync engine picks up
// anything marked dirty and sends it to the server when there is a connection.

const now = () => Date.now();
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

function touched(db) {
  db.localWrites.dispatchEvent(new Event('write'));
}

const sortMembers = (members) => [...members].sort((a, b) => (a.id < b.id ? -1 : 1));

export async function createGroup(db, { name, emoji, currency, myName, friendNames }) {
  const t = now();
  const me = { id: newId(), name: myName.trim(), removed: false, updatedAt: t };
  const friends = friendNames
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => ({ id: newId(), name: n, removed: false, updatedAt: t }));
  const group = {
    id: newId(),
    name: name.trim(),
    emoji,
    currency,
    members: sortMembers([me, ...friends]),
    createdAt: t,
    updatedAt: t,
    deleted: false,
    dirty: 1,
  };
  await db.transaction('rw', db.groups, db.meta, async () => {
    await db.groups.add(group);
    await setMeta(db, `me:${group.id}`, me.id);
  });
  touched(db);
  return group.id;
}

export async function updateGroup(db, id, patch) {
  await db.groups.update(id, { ...patch, updatedAt: now(), dirty: 1 });
  touched(db);
}

export async function addMember(db, groupId, name) {
  const t = now();
  await db.transaction('rw', db.groups, async () => {
    const g = await db.groups.get(groupId);
    const member = { id: newId(), name: name.trim(), removed: false, updatedAt: t };
    await db.groups.update(groupId, { members: sortMembers([...g.members, member]), updatedAt: t, dirty: 1 });
  });
  touched(db);
}

export async function updateMember(db, groupId, memberId, patch) {
  const t = now();
  await db.transaction('rw', db.groups, async () => {
    const g = await db.groups.get(groupId);
    const members = g.members.map((m) => (m.id === memberId ? { ...m, ...patch, updatedAt: t } : m));
    await db.groups.update(groupId, { members, updatedAt: t, dirty: 1 });
  });
  touched(db);
}

export async function saveExpense(db, expense) {
  const t = now();
  const existing = expense.id ? await db.expenses.get(expense.id) : null;
  const record = {
    note: '',
    ...existing,
    ...expense,
    id: expense.id ?? newId(),
    date: expense.date || today(),
    createdAt: existing?.createdAt ?? t,
    updatedAt: t,
    deleted: false,
    dirty: 1,
  };
  await db.expenses.put(record);
  touched(db);
  return record.id;
}

export async function deleteExpense(db, id) {
  await db.expenses.update(id, { deleted: true, updatedAt: now(), dirty: 1 });
  touched(db);
}

export async function saveSettlement(db, { groupId, from, to, amount, date, note = '' }) {
  const t = now();
  const record = {
    id: newId(),
    groupId,
    from,
    to,
    amount,
    date: date || today(),
    note,
    createdAt: t,
    updatedAt: t,
    deleted: false,
    dirty: 1,
  };
  await db.settlements.add(record);
  touched(db);
  return record.id;
}

export async function deleteSettlement(db, id) {
  await db.settlements.update(id, { deleted: true, updatedAt: now(), dirty: 1 });
  touched(db);
}

/**
 * Undo a delete. Deletes are sticky across devices (see shared/merge.js), so instead of
 * un-deleting we put back an identical copy with a new id. This works even if the delete
 * has already synced to other phones.
 */
export async function restoreDeleted(db, kind, id) {
  const table = kind === 'expense' ? db.expenses : db.settlements;
  const old = await table.get(id);
  if (!old) return null;
  const t = now();
  // eslint-disable-next-line no-unused-vars
  const { dirty, ...rest } = old;
  const copy = { ...rest, id: newId(), deleted: false, createdAt: old.createdAt, updatedAt: t, dirty: 1 };
  await table.add(copy);
  touched(db);
  return copy.id;
}

/** Remove a group and everything in it from this device only. */
export async function purgeGroup(db, groupId) {
  await db.transaction('rw', [db.groups, db.expenses, db.settlements, db.meta], async () => {
    await db.groups.delete(groupId);
    await db.expenses.where('groupId').equals(groupId).delete();
    await db.settlements.where('groupId').equals(groupId).delete();
    await db.meta.bulkDelete([`me:${groupId}`, `since:${groupId}`, `problem:${groupId}`]);
  });
}

/** Delete for everyone if the group is shared, otherwise just remove it here. */
export async function deleteGroup(db, groupId) {
  const g = await db.groups.get(groupId);
  if (!g) return;
  if (g.code) {
    await db.groups.update(groupId, { deleted: true, updatedAt: now(), dirty: 1 });
    touched(db);
  } else {
    await purgeGroup(db, groupId);
  }
}

export { today };
