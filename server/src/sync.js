import { randomInt } from 'node:crypto';
import { mergeGroup, mergeRecord, changes, CODE_ALPHABET, CODE_LENGTH } from '../../shared/index.js';
import { validateEach } from './validation.js';

// Devices ask for "everything that changed since T". Writes from concurrent requests can
// land slightly out of order, so each device is told to ask again from a little before
// the moment we answered. Records it already has simply merge to no-ops.
export const SAFETY_WINDOW_MS = 10_000;
// Never trust a device clock that is far in the future, or its edits would win forever.
const MAX_CLOCK_SKEW_MS = 60_000;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const withoutServerFields = (doc) => {
  if (!doc) return doc;
  const { serverUpdatedAt, ...rest } = doc;
  return rest;
};

export function createSyncService(store, { now = () => Date.now() } = {}) {
  function clampClock(doc) {
    const limit = now() + MAX_CLOCK_SKEW_MS;
    return doc.updatedAt > limit ? { ...doc, updatedAt: limit } : doc;
  }

  async function newCode() {
    for (let attempt = 0; attempt < 10; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!(await store.findGroupByCode(code))) return code;
    }
    throw new Error('Could not generate a unique group code');
  }

  /**
   * Merge incoming records into the store. Only records belonging to `allowedGroups`
   * are accepted, and a record can never be moved to another group.
   */
  async function apply(kind, records, allowedGroups) {
    const accepted = records
      .map(clampClock)
      .filter((r) => allowedGroups.has(kind === 'groups' ? r.id : r.groupId));
    if (accepted.length === 0) return 0;

    const existing = new Map(
      (await store.findByIds(
        kind,
        accepted.map((r) => r.id)
      )).map((d) => [d.id, d])
    );
    const stamp = now();
    const writes = [];
    for (const incoming of accepted) {
      const stored = existing.get(incoming.id);
      const current = withoutServerFields(stored);
      if (current && kind !== 'groups' && current.groupId !== incoming.groupId) continue;

      let merged;
      if (kind === 'groups') {
        // The share code is assigned by the server and can't be changed by devices.
        merged = { ...mergeGroup(current, incoming), code: stored?.code };
        if (!merged.code) delete merged.code;
      } else {
        merged = mergeRecord(current, incoming);
      }
      if (changes(current, merged)) writes.push({ ...merged, serverUpdatedAt: stamp });
      existing.set(incoming.id, { ...merged, serverUpdatedAt: stamp });
    }
    await store.putMany(kind, writes);
    return writes.length;
  }

  async function bundle(groupId) {
    const [groups, expenses, settlements] = await Promise.all([
      store.findSince('groups', groupId, 0),
      store.findSince('expenses', groupId, 0),
      store.findSince('settlements', groupId, 0),
    ]);
    return {
      group: withoutServerFields(groups[0]),
      expenses: expenses.filter((e) => !e.deleted).map(withoutServerFields),
      settlements: settlements.filter((s) => !s.deleted).map(withoutServerFields),
    };
  }

  return {
    /** Upload a group that so far lived only on one device, and give it a share code. */
    async share(body) {
      const started = now();
      const { valid: groups, rejected } = validateEach('groups', [body.group]);
      if (groups.length === 0) throw new HttpError(400, rejected[0]?.error ?? 'Invalid group');
      const group = groups[0];
      if (group.deleted) throw new HttpError(400, 'Cannot share a deleted group');

      const [stored] = await store.findByIds('groups', [group.id]);
      if (stored?.deleted) throw new HttpError(410, 'This group was deleted');
      const code = stored?.code ?? (await newCode());
      if (!stored) {
        await store.putMany('groups', [{ ...clampClock(group), code, serverUpdatedAt: now() }]);
      }

      const allowed = new Set([group.id]);
      const expenses = validateEach('expenses', body.expenses);
      const settlements = validateEach('settlements', body.settlements);
      if (stored) await apply('groups', [group], allowed);
      await apply('expenses', expenses.valid, allowed);
      await apply('settlements', settlements.valid, allowed);

      return {
        code,
        since: started - SAFETY_WINDOW_MS,
        rejected: [...rejected, ...expenses.rejected, ...settlements.rejected],
      };
    },

    /** Look a group up by its share code and return everything in it. */
    async join(code) {
      const started = now();
      const group = await store.findGroupByCode(code);
      if (!group || group.deleted) throw new HttpError(404, 'No group with that code');
      return { ...(await bundle(group.id)), since: started - SAFETY_WINDOW_MS };
    },

    /**
     * Two-way sync for every shared group on a device:
     *   push: merge the device's unsynced edits into the server copy
     *   pull: return everything that changed since the device last synced
     */
    async sync({ groups: requested, changes: incoming }) {
      const started = now();
      const stored = new Map(
        (await store.findByIds(
          'groups',
          requested.map((g) => g.id)
        )).map((g) => [g.id, g])
      );

      const allowed = new Set();
      const status = {};
      for (const g of requested) {
        const s = stored.get(g.id);
        if (!s || s.code !== g.code) status[g.id] = { status: 'not_found' };
        else {
          allowed.add(g.id);
          status[g.id] = { status: s.deleted ? 'deleted' : 'ok', since: started - SAFETY_WINDOW_MS };
        }
      }

      const rejected = [];
      const pushed = {};
      for (const kind of ['groups', 'expenses', 'settlements']) {
        const { valid, rejected: bad } = validateEach(kind, incoming[kind]);
        rejected.push(...bad);
        pushed[kind] = await apply(kind, valid, allowed);
      }

      const out = { groups: [], expenses: [], settlements: [] };
      for (const g of requested) {
        if (!allowed.has(g.id)) continue;
        for (const kind of Object.keys(out)) {
          const docs = await store.findSince(kind, g.id, g.since);
          out[kind].push(...docs.map(withoutServerFields));
        }
      }

      return { groups: status, changes: out, rejected, pushed };
    },
  };
}
