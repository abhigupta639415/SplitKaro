import Dexie from 'dexie';

/**
 * The browser database (IndexedDB) is the app's source of truth. Every screen reads
 * from it and every edit is written to it first, so the app works fully offline.
 * `dirty: 1` marks records the server hasn't seen yet.
 */
export function createDb(name = 'splitkaro') {
  const db = new Dexie(name);
  db.version(1).stores({
    groups: 'id, dirty',
    expenses: 'id, groupId, dirty',
    settlements: 'id, groupId, dirty',
    meta: 'key',
  });
  // Fired after every local edit so the sync engine can push it.
  db.localWrites = new EventTarget();
  return db;
}

export const KINDS = ['groups', 'expenses', 'settlements'];

/** Remove local-only fields before sending a record to the server. */
export function strip(record) {
  // eslint-disable-next-line no-unused-vars
  const { dirty, ...rest } = record;
  return rest;
}

export async function getMeta(db, key, fallback = undefined) {
  return (await db.meta.get(key))?.value ?? fallback;
}

export function setMeta(db, key, value) {
  return db.meta.put({ key, value });
}
