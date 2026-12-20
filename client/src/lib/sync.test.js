import 'fake-indexeddb/auto';
import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createApp } from '../../../server/src/app.js';
import { createMemoryStore } from '../../../server/src/store/memoryStore.js';
import { computeBalances, computeSplits } from '@shared/index.js';
import { createDb } from './db.js';
import { createSyncEngine } from './sync.js';
import * as data from './data.js';

// Two "phones" with their own IndexedDB, talking to a real API server over HTTP.

let server;
let base;
let online;

beforeAll(async () => {
  const app = createApp({ store: createMemoryStore(), clientDist: false, rateLimits: false });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server.close());

let n = 0;
function device() {
  const db = createDb(`device-${++n}`);
  // Each device can be switched offline independently.
  const state = { online: true };
  const fetchImpl = (...args) => (state.online && online ? fetch(...args) : Promise.reject(new TypeError('Failed to fetch')));
  const engine = createSyncEngine(db, { apiBase: base, fetchImpl });
  return { db, engine, state };
}

async function addExpense(dev, groupId, description, amount, paidByName) {
  const g = await dev.db.groups.get(groupId);
  const payer = g.members.find((m) => m.name === paidByName);
  const { splits } = computeSplits(
    amount,
    'equal',
    g.members.map((m) => ({ memberId: m.id }))
  );
  return data.saveExpense(dev.db, { groupId, description, amount, paidBy: payer.id, splitType: 'equal', splits, category: 'food' });
}

async function balancesByName(dev, groupId) {
  const g = await dev.db.groups.get(groupId);
  const expenses = (await dev.db.expenses.where('groupId').equals(groupId).toArray()).filter((e) => !e.deleted);
  const settlements = (await dev.db.settlements.where('groupId').equals(groupId).toArray()).filter((s) => !s.deleted);
  const bal = computeBalances(
    g.members.map((m) => m.id),
    expenses,
    settlements
  );
  return Object.fromEntries(g.members.map((m) => [m.name, bal[m.id]]));
}

beforeEach(() => {
  online = true;
});

describe('offline-first sync', () => {
  test('a group works fully offline before it is ever shared', async () => {
    const phone = device();
    phone.state.online = false;
    const gid = await data.createGroup(phone.db, { name: 'Flat 302', emoji: '🏠', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
    await addExpense(phone, gid, 'Wifi bill', 100000, 'Asha');
    await phone.engine.syncNow();
    expect(phone.engine.getState().status).toBe('idle'); // nothing shared, nothing to do
    expect(await balancesByName(phone, gid)).toEqual({ Asha: 50000, Bunty: -50000 });
  });

  test('share, join, edit offline on both phones, then converge', async () => {
    const phone = device();
    const laptop = device();

    const gid = await data.createGroup(phone.db, { name: 'Goa', emoji: '🏖️', currency: 'INR', myName: 'Asha', friendNames: ['Bunty', 'Chintu'] });
    await addExpense(phone, gid, 'Shack dinner', 300000, 'Asha');
    const code = await phone.engine.share(gid);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);

    const joinedId = await laptop.engine.join(code.toLowerCase());
    expect(joinedId).toBe(gid);
    expect((await laptop.db.expenses.toArray()).map((e) => e.description)).toEqual(['Shack dinner']);

    // Both go offline (flight mode on the way back) and keep adding stuff.
    phone.state.online = false;
    laptop.state.online = false;
    await addExpense(phone, gid, 'Scooters', 90000, 'Bunty');
    await addExpense(laptop, gid, 'Cab to airport', 120000, 'Chintu');
    await data.addMember(laptop.db, gid, 'Dolly');
    await phone.engine.syncNow();
    expect(phone.engine.getState().status).toBe('error');
    expect(await phone.db.expenses.where('dirty').equals(1).count()).toBe(1);

    // Back online: sync both, twice, in any order.
    phone.state.online = true;
    laptop.state.online = true;
    await phone.engine.syncNow();
    await laptop.engine.syncNow();
    await phone.engine.syncNow();

    const descriptions = async (d) =>
      (await d.db.expenses.toArray()).map((e) => e.description).sort();
    expect(await descriptions(phone)).toEqual(['Cab to airport', 'Scooters', 'Shack dinner']);
    expect(await descriptions(laptop)).toEqual(await descriptions(phone));
    expect((await phone.db.groups.get(gid)).members.map((m) => m.name).sort()).toEqual(['Asha', 'Bunty', 'Chintu', 'Dolly']);
    expect(await balancesByName(phone, gid)).toEqual(await balancesByName(laptop, gid));

    // Nothing left waiting.
    for (const d of [phone, laptop]) {
      for (const kind of ['groups', 'expenses', 'settlements']) {
        expect(await d.db[kind].where('dirty').equals(1).count()).toBe(0);
      }
      expect(d.engine.getState().status).toBe('synced');
    }
  });

  test('conflicting edits: the latest one wins everywhere; deletes stick', async () => {
    const phone = device();
    const laptop = device();
    const gid = await data.createGroup(phone.db, { name: 'Office lunch', emoji: '🍱', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
    const eid = await addExpense(phone, gid, 'Biryani', 80000, 'Asha');
    const code = await phone.engine.share(gid);
    await laptop.engine.join(code);

    phone.state.online = false;
    laptop.state.online = false;
    await data.saveExpense(phone.db, { ...(await phone.db.expenses.get(eid)), description: 'Biryani (phone)' });
    await new Promise((r) => setTimeout(r, 5));
    await data.saveExpense(laptop.db, { ...(await laptop.db.expenses.get(eid)), description: 'Biryani + lassi' });
    phone.state.online = true;
    laptop.state.online = true;

    await phone.engine.syncNow();
    await laptop.engine.syncNow();
    await phone.engine.syncNow();
    expect((await phone.db.expenses.get(eid)).description).toBe('Biryani + lassi');
    expect((await laptop.db.expenses.get(eid)).description).toBe('Biryani + lassi');

    // Laptop deletes, phone edits afterwards while offline: the delete still wins.
    await data.deleteExpense(laptop.db, eid);
    await laptop.engine.syncNow();
    phone.state.online = false;
    await data.saveExpense(phone.db, { ...(await phone.db.expenses.get(eid)), description: 'too late' });
    phone.state.online = true;
    await phone.engine.syncNow();
    expect((await phone.db.expenses.get(eid)).deleted).toBe(true);
  });

  test('settling up syncs and zeroes balances', async () => {
    const phone = device();
    const laptop = device();
    const gid = await data.createGroup(phone.db, { name: 'Trek', emoji: '⛰️', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
    await addExpense(phone, gid, 'Permits', 200000, 'Asha');
    const code = await phone.engine.share(gid);
    await laptop.engine.join(code);
    const g = await laptop.db.groups.get(gid);
    const asha = g.members.find((m) => m.name === 'Asha');
    const bunty = g.members.find((m) => m.name === 'Bunty');
    await data.saveSettlement(laptop.db, { groupId: gid, from: bunty.id, to: asha.id, amount: 100000 });
    await laptop.engine.syncNow();
    await phone.engine.syncNow();
    expect(await balancesByName(phone, gid)).toEqual({ Asha: 0, Bunty: 0 });
  });

  test('deleting a shared group removes it from every device', async () => {
    const phone = device();
    const laptop = device();
    const gid = await data.createGroup(phone.db, { name: 'Old trip', emoji: '🧳', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
    await addExpense(phone, gid, 'Tickets', 5000, 'Asha');
    const code = await phone.engine.share(gid);
    await laptop.engine.join(code);

    await data.deleteGroup(phone.db, gid);
    await phone.engine.syncNow();
    await laptop.engine.syncNow();
    expect(await phone.db.groups.get(gid)).toBeUndefined();
    expect(await laptop.db.groups.get(gid)).toBeUndefined();
    expect(await laptop.db.expenses.where('groupId').equals(gid).count()).toBe(0);
    await expect(device().engine.join(code)).rejects.toThrow(/No group/);
  });

  test('a server that lost the group is reported, not retried forever', async () => {
    const phone = device();
    const gid = await data.createGroup(phone.db, { name: 'Ghost', emoji: '👻', currency: 'INR', myName: 'Asha', friendNames: ['Bunty'] });
    await phone.db.groups.update(gid, { code: 'ABCDEF' }); // pretend it was shared with a server that forgot it
    await phone.engine.syncNow();
    expect((await phone.db.meta.get(`problem:${gid}`))?.value).toBe('not_found');
  });
});
