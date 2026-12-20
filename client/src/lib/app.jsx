import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { createDb } from './db.js';
import { createSyncEngine } from './sync.js';

export const db = createDb();
export const engine = createSyncEngine(db, { apiBase: import.meta.env.VITE_API_URL ?? '' });

const AppContext = createContext({ db, engine });

export function AppProvider({ children }) {
  useEffect(() => engine.start(), []);
  return <AppContext.Provider value={{ db, engine }}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);

export function useSyncState() {
  return useSyncExternalStore(engine.subscribe, engine.getState);
}

/** Number of edits in shared groups that haven't reached the server yet. */
export function usePendingCount() {
  return useLiveQuery(async () => {
    const shared = new Set((await db.groups.toArray()).filter((g) => g.code).map((g) => g.id));
    let n = 0;
    for (const kind of ['groups', 'expenses', 'settlements']) {
      const dirty = await db[kind].where('dirty').equals(1).toArray();
      n += dirty.filter((r) => shared.has(kind === 'groups' ? r.id : r.groupId)).length;
    }
    return n;
  }, [], 0);
}

/** A group with its members, expenses, settlements and "who am I" for this device. */
export function useGroup(groupId) {
  return useLiveQuery(async () => {
    const group = await db.groups.get(groupId);
    if (!group || group.deleted) return { group: null };
    const [expenses, settlements, me, problem] = await Promise.all([
      db.expenses.where('groupId').equals(groupId).toArray(),
      db.settlements.where('groupId').equals(groupId).toArray(),
      db.meta.get(`me:${groupId}`),
      db.meta.get(`problem:${groupId}`),
    ]);
    return {
      group,
      expenses: expenses.filter((e) => !e.deleted),
      settlements: settlements.filter((s) => !s.deleted),
      meId: me?.value ?? null,
      problem: problem?.value ?? null,
    };
  }, [groupId]);
}

/** Captures the browser's "install app" prompt so we can show our own button. */
export function useInstallPrompt() {
  const [prompt, setPrompt] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    const installed = () => setPrompt(null);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  if (!prompt) return null;
  return async () => {
    prompt.prompt();
    await prompt.userChoice;
    setPrompt(null);
  };
}
