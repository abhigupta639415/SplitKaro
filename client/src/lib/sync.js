import { mergeGroup, mergeRecord, changes } from '@shared/merge.js';
import { KINDS, strip, getMeta, setMeta } from './db.js';
import { purgeGroup } from './data.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/**
 * Merge records that came from the server into the local database.
 * A record stays dirty only if the local copy still has edits the server lacks.
 */
export async function applyRemote(db, incoming) {
  await db.transaction('rw', db.groups, db.expenses, db.settlements, async () => {
    for (const kind of KINDS) {
      const remote = incoming[kind] ?? [];
      if (remote.length === 0) continue;
      const locals = await db[kind].bulkGet(remote.map((r) => r.id));
      const writes = [];
      remote.forEach((r, i) => {
        const local = locals[i];
        const clean = local ? strip(local) : undefined;
        const merged = kind === 'groups' ? mergeGroup(clean, r) : mergeRecord(clean, r);
        const dirty = local?.dirty === 1 && changes(r, merged) ? 1 : 0;
        if (local && !changes(clean, merged) && (local.dirty ?? 0) === dirty) return;
        writes.push({ ...merged, dirty });
      });
      if (writes.length) await db[kind].bulkPut(writes);
    }
  });
}

/**
 * The sync engine. One per database.
 *
 *  - pushes local edits (dirty records) of shared groups
 *  - pulls everything that changed on the server since the last sync
 *  - runs after edits (debounced), when the device comes back online,
 *    when the tab becomes visible, and every 30 seconds
 */
export function createSyncEngine(db, { apiBase = '', fetchImpl = (...a) => fetch(...a), debounceMs = 800 } = {}) {
  let state = { status: isOnline() ? 'idle' : 'offline', lastSyncedAt: null, error: null };
  const listeners = new Set();
  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };

  async function post(path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetchImpl(`${apiBase}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, data.error || `Server error (${res.status})`);
      return data;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(0, "Can't reach the server. Check your connection.");
    } finally {
      clearTimeout(timer);
    }
  }

  async function doSync() {
    if (!isOnline()) return set({ status: 'offline' });
    const groups = (await db.groups.toArray()).filter((g) => g.code);
    if (groups.length === 0) return set({ status: 'idle', error: null });

    set({ status: 'syncing' });
    const ids = new Set(groups.map((g) => g.id));
    const since = await db.meta.bulkGet(groups.map((g) => `since:${g.id}`));
    const pushed = {};
    for (const kind of KINDS) {
      const dirty = await db[kind].where('dirty').equals(1).toArray();
      pushed[kind] = dirty.filter((r) => ids.has(kind === 'groups' ? r.id : r.groupId));
    }

    const res = await post('/api/sync', {
      groups: groups.map((g, i) => ({ id: g.id, code: g.code, since: since[i]?.value ?? 0 })),
      changes: Object.fromEntries(KINDS.map((k) => [k, pushed[k].map(strip)])),
    });

    await applyRemote(db, res.changes);

    await db.transaction('rw', [db.groups, db.expenses, db.settlements, db.meta], async () => {
      // Edits made while the request was in flight have a newer updatedAt and stay dirty.
      for (const kind of KINDS) {
        for (const sent of pushed[kind]) {
          const current = await db[kind].get(sent.id);
          if (current?.dirty && current.updatedAt === sent.updatedAt) await db[kind].update(sent.id, { dirty: 0 });
        }
      }
      for (const [id, s] of Object.entries(res.groups)) {
        if (s.status === 'not_found') await setMeta(db, `problem:${id}`, 'not_found');
        else {
          await setMeta(db, `since:${id}`, s.since);
          await db.meta.delete(`problem:${id}`);
        }
      }
    });

    // Groups deleted for everyone: once the server knows, drop them from this device.
    for (const g of await db.groups.toArray()) {
      if (g.deleted && !g.dirty) await purgeGroup(db, g.id);
    }

    if (res.rejected?.length) console.warn('[sync] server rejected some records', res.rejected);
    set({ status: 'synced', lastSyncedAt: Date.now(), error: null });
  }

  let running = null;
  let queued = null;
  let failures = 0;
  let timer = null;

  /** Sync now. If a sync is already running, one more run is queued after it. */
  function syncNow() {
    if (running) {
      queued ??= running.then(() => {
        queued = null;
        return syncNow();
      });
      return queued;
    }
    running = doSync()
      .then(() => {
        failures = 0;
      })
      .catch((err) => {
        failures++;
        set({ status: isOnline() ? 'error' : 'offline', error: err.message });
        if (isOnline()) schedule(Math.min(60_000, 2000 * 2 ** failures));
      })
      .finally(() => {
        running = null;
      });
    return running;
  }

  function schedule(delay = debounceMs) {
    clearTimeout(timer);
    timer = setTimeout(syncNow, delay);
  }

  /** Upload a group that only exists on this device and get a share code for it. */
  async function share(groupId) {
    const group = await db.groups.get(groupId);
    const [expenses, settlements] = await Promise.all([
      db.expenses.where('groupId').equals(groupId).toArray(),
      db.settlements.where('groupId').equals(groupId).toArray(),
    ]);
    const res = await post('/api/groups/share', {
      group: strip(group),
      expenses: expenses.map(strip),
      settlements: settlements.map(strip),
    });
    await db.transaction('rw', [db.groups, db.expenses, db.settlements, db.meta], async () => {
      await db.groups.update(groupId, { code: res.code, dirty: 0 });
      await db.expenses.where('groupId').equals(groupId).modify({ dirty: 0 });
      await db.settlements.where('groupId').equals(groupId).modify({ dirty: 0 });
      await setMeta(db, `since:${groupId}`, res.since);
    });
    schedule(0);
    return res.code;
  }

  /** Download a group by its share code. Returns the group id. */
  async function join(code) {
    const res = await post('/api/groups/join', { code });
    await applyRemote(db, { groups: [res.group], expenses: res.expenses, settlements: res.settlements });
    const existing = await getMeta(db, `since:${res.group.id}`);
    if (existing === undefined) await setMeta(db, `since:${res.group.id}`, res.since);
    return res.group.id;
  }

  function start() {
    const onWrite = () => schedule();
    const onOnline = () => {
      set({ status: 'idle' });
      schedule(0);
    };
    const onOffline = () => set({ status: 'offline' });
    const onVisible = () => document.visibilityState === 'visible' && schedule(0);
    db.localWrites.addEventListener('write', onWrite);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    const interval = setInterval(() => document.visibilityState === 'visible' && syncNow(), 30_000);
    schedule(0);
    return () => {
      db.localWrites.removeEventListener('write', onWrite);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(interval);
      clearTimeout(timer);
    };
  }

  return {
    syncNow,
    schedule,
    share,
    join,
    start,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
