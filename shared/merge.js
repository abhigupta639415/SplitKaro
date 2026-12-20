// Conflict resolution used on BOTH the server and every device, so that all copies
// converge to the same state no matter what order changes arrive in.
//
// Rules:
//  1. Deletes are sticky: once a record is deleted anywhere, it stays deleted.
//  2. Otherwise the newest edit wins (last-write-wins on `updatedAt`).
//  3. Group members are merged one by one, so two people adding friends to the same
//     group while offline both keep their additions.

function newer(a, b) {
  return b.updatedAt > a.updatedAt ? b : a;
}

/** Merge two copies of an expense or settlement. */
export function mergeRecord(local, incoming) {
  if (!local) return incoming;
  if (!incoming) return local;
  if (local.deleted && !incoming.deleted) return local;
  if (incoming.deleted && !local.deleted) return incoming;
  return newer(local, incoming);
}

export function mergeMembers(a = [], b = []) {
  const byId = new Map();
  for (const m of a) byId.set(m.id, m);
  for (const m of b) {
    const existing = byId.get(m.id);
    byId.set(m.id, existing ? newer(existing, m) : m);
  }
  // Sorted by id so every copy ends up byte-for-byte identical; the UI sorts by name.
  return [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

/** Merge two copies of a group. */
export function mergeGroup(local, incoming) {
  if (!local) return incoming;
  if (!incoming) return local;
  const base = mergeRecord(local, incoming);
  return {
    ...base,
    code: local.code || incoming.code || base.code,
    members: mergeMembers(local.members, incoming.members),
    updatedAt: Math.max(local.updatedAt, incoming.updatedAt),
  };
}

/** JSON with sorted keys, so two copies with the same content compare equal. */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** True when `merged` differs from what we already have. */
export function changes(local, merged) {
  return !local || stableStringify(local) !== stableStringify(merged);
}
