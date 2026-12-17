// Intent (approved plan for a public demo employers can open): each visitor's
// sandbox starts with about six weeks of made-up ticks across the habits,
// ending last night, realistic and imperfect, with the evening check-in on a
// 29-night streak so the first tap reaches Ascend at 30; Reset demo wipes the
// sandbox and seeds it again. These run the sandbox's real routes on
// node:sqlite; the Worker runs the same code on a Durable Object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { addDays } from '@habit/shared';
import { migrate, readMigrations } from '../src/db.ts';
import { createSandbox } from '../src/demo/sandbox.ts';
import { sqlTransaction } from '../src/sql.ts';

const THU_17_DEC_8PM = '2026-12-17T09:00:00Z'; // 8:00 PM Thu 17 Dec AEDT
const TONIGHT = '2026-12-17';

function sandbox() {
  const db = new DatabaseSync(':memory:');
  const s = createSandbox({ db, transaction: sqlTransaction(db), migrations: readMigrations(), now: () => new Date(THU_17_DEC_8PM) });
  s.fill();
  const get = async (path: string) => (await s.app.request(path)).json();
  const post = (path: string, body?: object) =>
    s.app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return { db, get, post };
}

test('a new sandbox holds a 29-night streak ending last night, with nothing left to celebrate', async () => {
  const s = sandbox();
  const today = await s.get('/api/today');
  assert.deepEqual(today.streak, { current: 29, best: 29, doneTonight: false });
  assert.equal(today.tier.name, 'Rampage');
  assert.deepEqual(today.celebrations, []);
  assert.ok(today.habits.every((h: { tonight: number }) => h.tonight === 0), 'nothing is ticked tonight');
});

test('the first tap tonight reaches Ascend at 30 nights, as a milestone', async () => {
  const s = sandbox();
  const res = await s.post('/api/checkins', { source: 'tap' });
  assert.equal(res.status, 201);
  const tick = await res.json();
  assert.equal(tick.nightNumber, 30);
  assert.equal(tick.tier.name, 'Ascend');
  assert.equal(tick.milestone, true);
});

test('the history covers six weeks ending last night, every habit ticked on some nights and none on every night', async () => {
  const s = sandbox();
  const { habits, ticks } = await s.get('/api/data/ticks');
  const nights = new Set<string>(ticks.map((t: string[]) => t[1]));
  assert.equal([...nights].sort().at(-1), addDays(TONIGHT, -1));
  assert.equal([...nights].sort()[0], addDays(TONIGHT, -42));
  for (const h of habits as { id: string; period: string }[]) {
    const own = new Set(ticks.filter((t: string[]) => t[0] === h.id).map((t: string[]) => t[1]));
    assert.ok(own.size > 0, `${h.id} has ticks`);
    assert.ok(own.size < 42, `${h.id} misses some nights`);
  }
  // The charts start each habit at its creation, so every habit dates from the first night.
  assert.ok(habits.every((h: { createdAt: string }) => h.createdAt < `${addDays(TONIGHT, -42)}T23:59`));
});

test('Reset demo takes tonight’s ticks away and brings back the same seeded history', async () => {
  const s = sandbox();
  const seeded = await s.get('/api/data/ticks');
  await s.post('/api/checkins', { source: 'tap' });
  await s.post('/api/checkins', { source: 'tap', habitId: 'water' });
  assert.equal((await s.get('/api/today')).streak.current, 30);

  const res = await s.post('/api/demo/reset');
  assert.equal(res.status, 200);
  const today = await s.get('/api/today');
  assert.deepEqual(today.streak, { current: 29, best: 29, doneTonight: false });
  assert.deepEqual((await s.get('/api/data/ticks')).ticks, seeded.ticks);
});

test('a sandbox migrated but never seeded, as after a seed that failed partway, gets its history on the next fill', async () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  const s = createSandbox({ db, transaction: sqlTransaction(db), migrations: readMigrations(), now: () => new Date(THU_17_DEC_8PM) });
  s.fill();
  const today = await (await s.app.request('/api/today')).json();
  assert.deepEqual(today.streak, { current: 29, best: 29, doneTonight: false });
});

test('filling a sandbox that already has its data changes nothing', async () => {
  const db = new DatabaseSync(':memory:');
  const options = { db, transaction: sqlTransaction(db), migrations: readMigrations(), now: () => new Date(THU_17_DEC_8PM) };
  const first = createSandbox(options);
  first.fill();
  await first.app.request('/api/checkins', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"source":"tap"}' });
  const count = () => Number(db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n);
  const before = count();
  // As a Durable Object does on its next request, or after it restarts.
  first.fill();
  createSandbox(options).fill();
  assert.equal(count(), before);
});
