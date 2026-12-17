// Intent (the owner's ask, the checklist plan piece 3): a read-only data page. It lists every
// table and view but SQLite's own, shows 100 rows a page newest first, refuses
// any name not in that list, reads through a connection that cannot write, and
// shows weekly_progress with met and extras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupOnDisk } from './helpers.ts';

const MON_7_DEC_8PM = '2026-12-07T09:00:00Z'; // 8:00 PM Mon 7 Dec AEDT
const TUE_8_DEC_8PM = '2026-12-08T09:00:00Z';
const WED_9_DEC_8PM = '2026-12-09T09:00:00Z';
const MON_14_DEC_8PM = '2026-12-14T09:00:00Z';

test('the table list names every table and view with its row count, and none of SQLite’s own', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  s.service.checkIn('tap');
  s.service.checkIn('tap', 'gym');
  // ANALYZE makes SQLite's own sqlite_stat1 table, which the page must not show.
  s.db.exec('ANALYZE');
  assert.ok(s.db.prepare(`SELECT 1 FROM sqlite_schema WHERE name = 'sqlite_stat1'`).get());

  const res = await s.app.request('/api/data/tables');
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).tables, [
    { name: 'checkins', kind: 'table', rows: 2 },
    { name: 'habits', kind: 'table', rows: 11 },
    { name: 'schema_migrations', kind: 'table', rows: 4 },
    { name: 'weekly_progress', kind: 'view', rows: 1 },
  ]);
});

test('a name that is not a listed table or view is refused, and nothing runs', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  s.db.exec('ANALYZE');
  for (const name of ['sqlite_schema', 'sqlite_stat1', 'streaks', 'habits"; DROP TABLE habits; --', 'checkins_by_week']) {
    const res = await s.app.request(`/api/data/tables/${encodeURIComponent(name)}`);
    assert.equal(res.status, 404, name);
    assert.deepEqual(await res.json(), { error: `No table or view called '${name}'.` });
  }
  assert.equal(Number(s.db.prepare('SELECT COUNT(*) AS n FROM habits').get()!.n), 11);
});

test('the data page’s connection cannot write, and the page has no write routes', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  s.service.checkIn('tap');
  assert.throws(() => s.dataDb.exec('DELETE FROM checkins'), /readonly/);
  assert.throws(() => s.dataDb.exec(`UPDATE habits SET name = 'x'`), /readonly/);
  assert.throws(() => s.dataDb.exec('CREATE TABLE notes (id INTEGER)'), /readonly/);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const path of ['/api/data/tables/checkins', '/api/data/ticks']) {
      const res = await s.app.request(path, { method });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  }
  assert.equal(Number(s.db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n), 1);
});

test('weekly_progress shows each week’s done, met and extras, newest week first', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  // Gym's target is 2 a week: three sessions in the week of 7 Dec meet it with one extra.
  s.service.checkIn('tap', 'gym');
  s.service.checkIn('tap', 'job-applications');
  s.at(TUE_8_DEC_8PM);
  s.service.checkIn('tap', 'gym');
  s.at(WED_9_DEC_8PM);
  s.service.checkIn('tap', 'gym');
  s.at(MON_14_DEC_8PM);
  s.service.checkIn('tap', 'gym');

  const res = await s.app.request('/api/data/tables/weekly_progress');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.kind, 'view');
  assert.deepEqual(body.columns, ['habit_id', 'week', 'target_count', 'done', 'met', 'extras']);
  assert.deepEqual(body.rows, [
    ['gym', '2026-12-14', 2, 1, 0, 0],
    ['job-applications', '2026-12-07', 5, 1, 0, 0],
    ['gym', '2026-12-07', 2, 3, 1, 1],
  ]);
});

test('a table shows 100 rows a page, newest first, with NULL kept as null', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  // Job applications have no per-night limit, so one night can hold 105 ticks.
  for (let i = 0; i < 105; i++) s.service.checkIn('tap', 'job-applications');

  const first = await (await s.app.request('/api/data/tables/checkins')).json();
  assert.equal(first.total, 105);
  assert.equal(first.pages, 2);
  assert.equal(first.rows.length, 100);
  const id = first.columns.indexOf('id');
  const celebrated = first.columns.indexOf('celebrated_at');
  assert.equal(first.rows[0][id], 105);
  assert.equal(first.rows[99][id], 6);
  assert.equal(first.rows[0][celebrated], null);

  const second = await (await s.app.request('/api/data/tables/checkins?page=2')).json();
  assert.deepEqual(second.rows.map((r: unknown[]) => r[id]), [5, 4, 3, 2, 1]);
  assert.equal((await s.app.request('/api/data/tables/checkins?page=0')).status, 400);
});

// Intent (the owner's ask): fun charts on the data page, filtered by range,
// habit and source. They count on the phone, so they need every habit with
// its target and every tick with its night, week, extra flag, source and time.
test('the charts read every habit and every tick, oldest tick first', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  s.service.checkIn('chat');
  s.service.checkIn('tap', 'gym');
  s.at(TUE_8_DEC_8PM);
  s.service.checkIn('tap', 'gym');
  s.at(WED_9_DEC_8PM);
  s.service.checkIn('tap', 'gym');

  const res = await s.app.request('/api/data/ticks');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    body.habits.map((h: { id: string }) => h.id),
    ['check-in', 'diet', 'water', 'walk', 'softdev', 'sleep', 'food-prep', 'gym', 'friends', 'clean', 'job-applications'],
  );
  const jobs = body.habits.find((h: { id: string }) => h.id === 'job-applications');
  assert.deepEqual([jobs.period, jobs.targetCount, jobs.perNight, jobs.archivedAt], ['week', 5, null, null]);
  assert.deepEqual(body.ticks, [
    ['check-in', '2026-12-07', '2026-12-07', 1, 0, 'chat', '2026-12-07T09:00:00.000Z'],
    ['gym', '2026-12-07', '2026-12-07', 2, 0, 'tap', '2026-12-07T09:00:00.000Z'],
    ['gym', '2026-12-08', '2026-12-07', 2, 0, 'tap', '2026-12-08T09:00:00.000Z'],
    // Gym's third session of the week is past its target of 2.
    ['gym', '2026-12-09', '2026-12-07', 2, 1, 'tap', '2026-12-09T09:00:00.000Z'],
  ]);
});

// Intent (approved plan for the public demo): a Cloudflare Durable Object
// keeps its own tables, such as _cf_KV, beside the app's; the data page hides
// them as it hides SQLite's, and refuses to open one.
test('the table list hides tables named like Cloudflare’s own, and refuses to open one', async (t) => {
  const s = setupOnDisk(MON_7_DEC_8PM);
  t.after(() => s.close());
  s.db.exec('CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB)');

  const names = (await (await s.app.request('/api/data/tables')).json()).tables.map((o: { name: string }) => o.name);
  assert.deepEqual(names, ['checkins', 'habits', 'schema_migrations', 'weekly_progress']);
  assert.equal((await s.app.request('/api/data/tables/_cf_KV')).status, 404);
});
