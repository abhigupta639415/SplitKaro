import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMemoryStore } from '../src/store/memoryStore.js';
import { newId } from '../../shared/index.js';

let clock;
let app;

beforeEach(() => {
  clock = 1_800_000_000_000;
  app = createApp({ store: createMemoryStore(), clientDist: false, rateLimits: false, now: () => clock });
});

const t = () => clock;

function makeGroup(overrides = {}) {
  const members = ['Asha', 'Bunty', 'Chintu'].map((name) => ({ id: newId(), name, updatedAt: t() }));
  return {
    id: newId(),
    name: 'Goa Trip',
    emoji: '🏖️',
    currency: 'INR',
    members,
    createdAt: t(),
    updatedAt: t(),
    deleted: false,
    ...overrides,
  };
}

function makeExpense(group, overrides = {}) {
  const [a, b, c] = group.members;
  return {
    id: newId(),
    groupId: group.id,
    description: 'Beach shack dinner',
    amount: 3000,
    paidBy: a.id,
    splitType: 'equal',
    splits: [
      { memberId: a.id, amount: 1000 },
      { memberId: b.id, amount: 1000 },
      { memberId: c.id, amount: 1000 },
    ],
    category: 'food',
    date: '2026-12-20',
    note: '',
    createdAt: t(),
    updatedAt: t(),
    deleted: false,
    ...overrides,
  };
}

async function share(group, expenses = [], settlements = []) {
  const res = await request(app).post('/api/groups/share').send({ group, expenses, settlements });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

test('health check reports the store', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.store, 'memory');
});

test('share gives a readable code and join returns the whole group', async () => {
  const group = makeGroup();
  const expense = makeExpense(group);
  const { code, since } = await share(group, [expense]);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(since, clock - 10_000);

  const res = await request(app).post('/api/groups/join').send({ code: code.toLowerCase().replace(/(...)/, '$1-') });
  assert.equal(res.status, 200);
  assert.equal(res.body.group.name, 'Goa Trip');
  assert.equal(res.body.group.code, code);
  assert.equal(res.body.expenses.length, 1);
  assert.equal(res.body.expenses[0].description, 'Beach shack dinner');
  assert.equal(res.body.expenses[0].serverUpdatedAt, undefined, 'internal fields are not leaked');
});

test('sharing the same group twice keeps the same code', async () => {
  const group = makeGroup();
  const first = await share(group);
  const second = await share({ ...group, name: 'Goa Trip!', updatedAt: t() + 1 });
  assert.equal(first.code, second.code);
});

test('join with an unknown or malformed code', async () => {
  assert.equal((await request(app).post('/api/groups/join').send({ code: 'ZZZZZZ' })).status, 404);
  const bad = await request(app).post('/api/groups/join').send({ code: '!!' });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /code/i);
});

test('two devices converge through sync', async () => {
  const group = makeGroup();
  const { code, since } = await share(group);

  // Phone adds an expense.
  const fromPhone = makeExpense(group, { description: 'Scooter rental', amount: 900, splits: group.members.map((m) => ({ memberId: m.id, amount: 300 })) });
  clock += 1000;
  let res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since }], changes: { expenses: [fromPhone] } });
  assert.equal(res.status, 200);
  assert.equal(res.body.pushed.expenses, 1);
  assert.equal(res.body.groups[group.id].status, 'ok');

  // Laptop pulls and sees it.
  clock += 1000;
  res = await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since }] });
  assert.deepEqual(
    res.body.changes.expenses.map((e) => e.description),
    ['Scooter rental']
  );
  const laptopSince = res.body.groups[group.id].since;

  // Laptop edits it later; phone's older edit loses.
  clock += 60_000;
  const laptopEdit = { ...fromPhone, description: 'Scooter rental (2 days)', updatedAt: t() };
  const phoneEdit = { ...fromPhone, description: 'Scooter', updatedAt: t() - 30_000 };
  await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since: laptopSince }], changes: { expenses: [laptopEdit] } });
  res = await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since: laptopSince }], changes: { expenses: [phoneEdit] } });
  assert.equal(res.body.pushed.expenses, 0, 'older edit is not written');
  assert.equal(res.body.changes.expenses.at(-1).description, 'Scooter rental (2 days)');
});

test('incremental pulls only return what changed', async () => {
  const group = makeGroup();
  const { code } = await share(group, [makeExpense(group), makeExpense(group)]);
  clock += 60_000;
  let res = await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since: 0 }] });
  assert.equal(res.body.changes.expenses.length, 2);
  const since = res.body.groups[group.id].since;

  clock += 60_000;
  res = await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since }] });
  assert.equal(res.body.changes.expenses.length, 0);
  assert.equal(res.body.changes.groups.length, 0);
});

test('a wrong code cannot read or write a group', async () => {
  const group = makeGroup();
  await share(group);
  const res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code: 'AAAAAA', since: 0 }], changes: { expenses: [makeExpense(group)] } });
  assert.equal(res.body.groups[group.id].status, 'not_found');
  assert.equal(res.body.pushed.expenses, 0);
  assert.equal(res.body.changes.expenses.length, 0);
});

test('records cannot be smuggled into a group the device has no code for', async () => {
  const mine = makeGroup();
  const theirs = makeGroup();
  const { code } = await share(mine);
  await share(theirs);
  const res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: mine.id, code, since: 0 }], changes: { expenses: [makeExpense(theirs)] } });
  assert.equal(res.body.pushed.expenses, 0);
});

test('invalid records are rejected one by one, the rest still sync', async () => {
  const group = makeGroup();
  const { code } = await share(group);
  const good = makeExpense(group);
  const badSum = makeExpense(group, { amount: 5000 });
  const res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since: 0 }], changes: { expenses: [good, badSum, { junk: true }] } });
  assert.equal(res.status, 200);
  assert.equal(res.body.pushed.expenses, 1);
  assert.equal(res.body.rejected.length, 2);
  assert.match(res.body.rejected[0].error, /add up/);
});

test('members added on two devices are both kept', async () => {
  const group = makeGroup();
  const { code } = await share(group);
  clock += 1000;
  const dolly = { id: newId(), name: 'Dolly', updatedAt: t() };
  const eshan = { id: newId(), name: 'Eshan', updatedAt: t() };
  await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since: 0 }], changes: { groups: [{ ...group, members: [...group.members, dolly], updatedAt: t() }] } });
  const res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since: 0 }], changes: { groups: [{ ...group, members: [...group.members, eshan], updatedAt: t() }] } });
  const names = res.body.changes.groups[0].members.map((m) => m.name);
  assert.deepEqual(names.sort(), ['Asha', 'Bunty', 'Chintu', 'Dolly', 'Eshan']);
  assert.equal(res.body.changes.groups[0].code, code, 'devices cannot change the code');
});

test('deleting a group reaches other devices and blocks new joins', async () => {
  const group = makeGroup();
  const { code } = await share(group);
  clock += 1000;
  await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since: 0 }], changes: { groups: [{ ...group, deleted: true, updatedAt: t() }] } });
  const res = await request(app).post('/api/sync').send({ groups: [{ id: group.id, code, since: 0 }] });
  assert.equal(res.body.groups[group.id].status, 'deleted');
  assert.equal(res.body.changes.groups[0].deleted, true);
  assert.equal((await request(app).post('/api/groups/join').send({ code })).status, 404);
});

test('clocks far in the future are clamped', async () => {
  const group = makeGroup();
  const { code } = await share(group);
  const cheat = makeExpense(group, { updatedAt: t() + 365 * 24 * 3600 * 1000 });
  const res = await request(app)
    .post('/api/sync')
    .send({ groups: [{ id: group.id, code, since: 0 }], changes: { expenses: [cheat] } });
  assert.equal(res.body.changes.expenses[0].updatedAt, t() + 60_000);
});

test('bad JSON and unknown routes', async () => {
  const res = await request(app).post('/api/sync').set('Content-Type', 'application/json').send('{oops');
  assert.equal(res.status, 400);
  assert.equal((await request(app).get('/api/nope')).status, 404);
});

test('UPI IDs sync, and an invalid one is dropped without blocking the group', async () => {
  const group = makeGroup();
  group.members[0].upi = 'Asha.G@OkAxis';
  group.members[1].upi = 'not a upi id';
  const { code } = await share(group);
  const res = await request(app).post('/api/groups/join').send({ code });
  const [asha, bunty] = group.members.map((m) => res.body.group.members.find((x) => x.id === m.id));
  assert.equal(asha.upi, 'asha.g@okaxis', 'stored normalised');
  assert.equal(bunty.upi, undefined, 'invalid UPI ID dropped');
  assert.equal(res.body.group.members.length, 3);
});
