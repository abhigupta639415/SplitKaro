// In-memory store with the same interface as the MongoDB store.
// Used by the tests and as a zero-setup "demo mode" when MONGODB_URI is not set.
// Data is lost when the server restarts.

const clone = (v) => structuredClone(v);

export function createMemoryStore() {
  const tables = { groups: new Map(), expenses: new Map(), settlements: new Map() };
  const groupIdOf = (kind, doc) => (kind === 'groups' ? doc.id : doc.groupId);

  return {
    kind: 'memory',

    async findByIds(kind, ids) {
      return ids.map((id) => tables[kind].get(id)).filter(Boolean).map(clone);
    },

    async putMany(kind, docs) {
      for (const d of docs) tables[kind].set(d.id, clone(d));
    },

    async findSince(kind, groupId, since) {
      return [...tables[kind].values()]
        .filter((d) => groupIdOf(kind, d) === groupId && d.serverUpdatedAt >= since)
        .map(clone);
    },

    async findGroupByCode(code) {
      for (const g of tables.groups.values()) if (g.code === code) return clone(g);
      return null;
    },

    async ping() {
      return true;
    },

    async close() {},
  };
}
