import mongoose from 'mongoose';

// Client-generated UUIDs are used as MongoDB _id, so the same record has the same id
// on every phone and on the server. `serverUpdatedAt` is stamped by the server on
// every write and is what devices use to ask "what changed since I last synced?".

const member = new mongoose.Schema(
  { id: String, name: String, removed: Boolean, upi: String, updatedAt: Number },
  { _id: false }
);

const split = new mongoose.Schema({ memberId: String, amount: Number, value: Number }, { _id: false });

const common = {
  _id: String,
  createdAt: Number,
  updatedAt: Number,
  deleted: { type: Boolean, default: false },
  serverUpdatedAt: { type: Number, required: true },
};

const groupSchema = new mongoose.Schema(
  {
    ...common,
    name: String,
    emoji: String,
    currency: String,
    code: { type: String, unique: true, sparse: true },
    members: [member],
  },
  { versionKey: false }
);
groupSchema.index({ _id: 1, serverUpdatedAt: 1 });

const expenseSchema = new mongoose.Schema(
  {
    ...common,
    groupId: { type: String, required: true },
    description: String,
    amount: Number,
    paidBy: String,
    splitType: String,
    splits: [split],
    category: String,
    date: String,
    note: String,
  },
  { versionKey: false }
);
expenseSchema.index({ groupId: 1, serverUpdatedAt: 1 });

const settlementSchema = new mongoose.Schema(
  {
    ...common,
    groupId: { type: String, required: true },
    from: String,
    to: String,
    amount: Number,
    date: String,
    note: String,
  },
  { versionKey: false }
);
settlementSchema.index({ groupId: 1, serverUpdatedAt: 1 });

const toApi = (doc) => {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
};
const toDb = ({ id, ...rest }) => ({ _id: id, ...rest });

/**
 * @param {string} uri  connection string; may leave out the password
 * @param {{ username?: string, password?: string }} [auth]  credentials kept outside the URI,
 *   so hosting dashboards can store the password as its own secret
 */
export async function createMongoStore(uri, auth = {}) {
  const options = { serverSelectionTimeoutMS: 10_000 };
  if (auth.username && auth.password) options.auth = { username: auth.username, password: auth.password };
  const conn = await mongoose.createConnection(uri, options).asPromise();
  const models = {
    groups: conn.model('Group', groupSchema),
    expenses: conn.model('Expense', expenseSchema),
    settlements: conn.model('Settlement', settlementSchema),
  };
  await Promise.all(Object.values(models).map((m) => m.syncIndexes()));

  return {
    kind: 'mongodb',

    async findByIds(kind, ids) {
      if (ids.length === 0) return [];
      const docs = await models[kind].find({ _id: { $in: ids } }).lean();
      return docs.map(toApi);
    },

    async putMany(kind, docs) {
      if (docs.length === 0) return;
      await models[kind].bulkWrite(
        docs.map((d) => ({
          replaceOne: { filter: { _id: d.id }, replacement: toDb(d), upsert: true },
        })),
        { ordered: false }
      );
    },

    async findSince(kind, groupId, since) {
      const filter =
        kind === 'groups'
          ? { _id: groupId, serverUpdatedAt: { $gte: since } }
          : { groupId, serverUpdatedAt: { $gte: since } };
      const docs = await models[kind].find(filter).lean();
      return docs.map(toApi);
    },

    async findGroupByCode(code) {
      return toApi(await models.groups.findOne({ code }).lean());
    },

    async ping() {
      await conn.db.admin().ping();
      return true;
    },

    async close() {
      await conn.close();
    },
  };
}
