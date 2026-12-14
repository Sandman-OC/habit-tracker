// Intent (approved plans): numbered migrations create the tables and seed the
// habits; restarting the server must not re-run them or lose rows. Migration
// 0002 (HAT-20 plan, piece 1) must carry every existing check-in over with its
// id, night, source and times, as the night's first tick and no extra.
// Migration 0003 takes journaling off the checklist (the captain: "I’m not
// interested in journaling! Just my specific habit suggestions please")
// without changing another habit or losing a check-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIGRATIONS_DIR, migrate, openDatabase } from '../src/db.ts';
import { createHabitService } from '../src/service.ts';

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'habit-migrations-'));
}

test('a database file keeps its rows and migrations across reopening', () => {
  const dir = tempDir();
  try {
    const path = join(dir, 'habit.db');
    const first = openDatabase(path);
    createHabitService({ db: first, now: () => new Date('2026-12-13T09:00:00Z') }).checkIn('chat');
    first.close();

    const second = openDatabase(path);
    assert.deepEqual(migrate(second), []);
    assert.deepEqual(
      second.prepare('SELECT version, name FROM schema_migrations ORDER BY version').all().map((r) => ({ ...r })),
      [
        { version: 1, name: '0001_create_habits_and_checkins.sql' },
        { version: 2, name: '0002_checklist_and_weekly_quotas.sql' },
        { version: 3, name: '0003_retire_journaling.sql' },
      ],
    );
    assert.equal(Number(second.prepare('SELECT COUNT(*) AS n FROM habits').get()!.n), 5);
    assert.equal(Number(second.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n), 1);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the database itself refuses a second tick with the same habit, night and number', () => {
  const db = openDatabase(':memory:');
  const insert = db.prepare(
    `INSERT INTO checkins (habit_id, day, seq, week, week_seq, target_count, period, checked_at, source)
     VALUES ('job-applications', '2026-12-13', ?, '2026-12-07', ?, 5, 'week', ?, 'chat')`,
  );
  insert.run(1, 1, '2026-12-13T09:00:00.000Z');
  insert.run(2, 2, '2026-12-13T09:05:00.000Z');
  assert.throws(() => insert.run(2, 3, '2026-12-13T10:00:00.000Z'), /UNIQUE constraint failed/);
});

test('migration 0002 carries a live-shaped database over without losing a check-in', () => {
  const dir = tempDir();
  try {
    // A database built by the server as it shipped before 0002: only 0001 ran.
    const shipped = join(dir, 'shipped-migrations');
    mkdirSync(shipped);
    copyFileSync(join(MIGRATIONS_DIR, '0001_create_habits_and_checkins.sql'), join(shipped, '0001_create_habits_and_checkins.sql'));
    const path = join(dir, 'habit.db');
    const old = openDatabase(path, shipped);
    const insert = old.prepare('INSERT INTO checkins (habit_id, day, checked_at, source, celebrated_at) VALUES (?, ?, ?, ?, ?)');
    // Nine nights with a missed Wednesday, chat and tap mixed, one 1 AM check-in
    // counted for the evening before, and tonight's reward not yet played.
    const rows: Array<[day: string, checkedAt: string, source: string, celebratedAt: string | null]> = [
      ['2026-12-05', '2026-12-05T10:12:30.114Z', 'chat', '2026-12-05T10:13:02.551Z'], // Sat 9:12 PM
      ['2026-12-06', '2026-12-06T09:41:07.902Z', 'tap', '2026-12-06T09:41:11.020Z'], // Sun 8:41 PM
      ['2026-12-07', '2026-12-07T11:58:44.310Z', 'chat', '2026-12-07T21:03:19.776Z'], // Mon 10:58 PM, seen next morning
      ['2026-12-08', '2026-12-08T14:20:05.000Z', 'tap', '2026-12-08T14:20:09.871Z'], // Wed 1:20 AM, Tuesday's night
      ['2026-12-10', '2026-12-10T08:30:00.507Z', 'chat', '2026-12-10T08:31:45.000Z'], // Thu 7:30 PM
      ['2026-12-11', '2026-12-11T10:02:16.333Z', 'tap', '2026-12-11T10:02:20.468Z'], // Fri 9:02 PM
      ['2026-12-12', '2026-12-12T12:45:51.120Z', 'chat', '2026-12-12T12:47:00.002Z'], // Sat 11:45 PM
      ['2026-12-13', '2026-12-13T09:15:38.640Z', 'tap', '2026-12-13T09:15:42.198Z'], // Sun 8:15 PM
      ['2026-12-14', '2026-12-14T09:05:27.729Z', 'chat', null], // Mon 8:05 PM, said in chat, reward sealed
    ];
    for (const [day, at, source, seen] of rows) insert.run('check-in', day, at, source, seen);
    const before = old.prepare('SELECT id, day, checked_at, source, celebrated_at FROM checkins ORDER BY id').all().map((r) => ({ ...r }));
    old.close();

    const db = openDatabase(path);
    assert.deepEqual(
      db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => Number(r.version)),
      [1, 2, 3],
    );
    const after = db
      .prepare('SELECT id, day, checked_at, source, celebrated_at, seq, week, week_seq, target_count, period, extra FROM checkins ORDER BY id')
      .all()
      .map((r) => ({ ...r }));
    assert.deepEqual(
      after.map(({ id, day, checked_at, source, celebrated_at }) => ({ id, day, checked_at, source, celebrated_at })),
      before,
    );
    // Mon 7 Dec opens the week of the 7th; Sat 5 and Sun 6 belong to the week of 30 Nov.
    assert.deepEqual(
      after.map((r) => [r.day, r.seq, r.week, r.week_seq, r.target_count, r.period, r.extra]),
      [
        ['2026-12-05', 1, '2026-11-30', 1, 1, 'day', 0],
        ['2026-12-06', 1, '2026-11-30', 2, 1, 'day', 0],
        ['2026-12-07', 1, '2026-12-07', 1, 1, 'day', 0],
        ['2026-12-08', 1, '2026-12-07', 2, 1, 'day', 0],
        ['2026-12-10', 1, '2026-12-07', 3, 1, 'day', 0],
        ['2026-12-11', 1, '2026-12-07', 4, 1, 'day', 0],
        ['2026-12-12', 1, '2026-12-07', 5, 1, 'day', 0],
        ['2026-12-13', 1, '2026-12-07', 6, 1, 'day', 0],
        ['2026-12-14', 1, '2026-12-14', 1, 1, 'day', 0],
      ],
    );
    assert.deepEqual(
      db.prepare('SELECT id, target_count, period, per_night, effect, minigame FROM habits ORDER BY sort_order').all().map((r) => ({ ...r })),
      [
        { id: 'check-in', target_count: 1, period: 'day', per_night: 1, effect: 'seal-slam', minigame: 'strike-the-slacker' },
        { id: 'water', target_count: 1, period: 'day', per_night: 1, effect: 'tidal-burst', minigame: 'tidal-cannon' },
        { id: 'stretches', target_count: 1, period: 'day', per_night: 1, effect: 'elastic-snap', minigame: 'tear-the-knot' },
        { id: 'gym', target_count: 2, period: 'week', per_night: 1, effect: 'iron-drop', minigame: 'iron-slam' },
        { id: 'job-applications', target_count: 5, period: 'week', per_night: null, effect: 'resume-strike', minigame: 'resume-shuriken' },
      ],
    );
    assert.deepEqual(db.prepare('SELECT * FROM weekly_progress').all(), []);

    // The streak reads the same nights: Thu 10 to Mon 14 unbroken after the missed Wednesday.
    const service = createHabitService({ db, now: () => new Date('2026-12-14T10:00:00Z') });
    const today = service.today();
    assert.deepEqual(today.streak, { current: 5, best: 5, doneTonight: true });
    assert.equal(today.tier?.name, 'Ignite');
    assert.deepEqual(
      today.celebrations.map((c) => [c.habitId, c.night, c.nightNumber]),
      [['check-in', '2026-12-14', 5]],
    );
    // A repeat check-in on a migrated night still records nothing.
    const again = service.checkIn('tap');
    assert.equal(again.alreadyCheckedIn, true);
    assert.equal(again.checkin.id, 9);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A database file as the checklist server shipped it, before 0003: only 0001 and 0002 ran. */
function shippedChecklistDatabase(dir: string) {
  const shipped = join(dir, 'shipped-migrations');
  mkdirSync(shipped);
  for (const name of ['0001_create_habits_and_checkins.sql', '0002_checklist_and_weekly_quotas.sql']) {
    copyFileSync(join(MIGRATIONS_DIR, name), join(shipped, name));
  }
  const path = join(dir, 'habit.db');
  return { path, db: openDatabase(path, shipped) };
}

const FIVE_HABITS = ['check-in', 'water', 'stretches', 'gym', 'job-applications'];

test('migration 0003 deletes the journaling habit where no journal tick exists', () => {
  const dir = tempDir();
  try {
    const { path, db: old } = shippedChecklistDatabase(dir);
    const service = createHabitService({ db: old, now: () => new Date('2026-12-14T09:30:00Z') }); // Mon 8:30 PM
    service.checkIn('tap');
    service.checkIn('tap', 'water');
    const before = old.prepare('SELECT * FROM checkins ORDER BY id').all().map((r) => ({ ...r }));
    old.close();

    const db = openDatabase(path);
    assert.deepEqual(db.prepare("SELECT id FROM habits WHERE id = 'journal'").all(), []);
    assert.deepEqual(db.prepare('SELECT id FROM habits ORDER BY sort_order').all().map((r) => r.id), FIVE_HABITS);
    assert.deepEqual(db.prepare('SELECT * FROM checkins ORDER BY id').all().map((r) => ({ ...r })), before);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('migration 0003 archives journaling where journal ticks exist, and keeps every tick and every other habit as it was', () => {
  const dir = tempDir();
  try {
    const { path, db: old } = shippedChecklistDatabase(dir);
    let now = new Date();
    const service = createHabitService({ db: old, now: () => now });
    // Three nights of the week of Monday 14 December as the checklist recorded
    // them: journal ticked on two, the second said in chat after midnight with
    // its reward not yet played.
    const nights: Array<[utc: string, source: 'chat' | 'tap', habits: string[]]> = [
      ['2026-12-14T09:30:00Z', 'tap', ['check-in', 'water', 'journal', 'gym', 'job-applications']], // Mon 8:30 PM
      ['2026-12-15T10:10:00Z', 'tap', ['check-in', 'stretches', 'job-applications', 'job-applications']], // Tue 9:10 PM
      ['2026-12-16T13:40:00Z', 'chat', ['check-in', 'water', 'stretches', 'journal', 'gym']], // Thu 12:40 AM, Wednesday's night
    ];
    for (const [utc, source, habits] of nights) {
      now = new Date(utc);
      for (const habit of habits) {
        const tick = service.checkIn(source, habit).checkin;
        if (source === 'tap') service.markSeen(tick.id);
      }
    }
    const ticksBefore = old.prepare('SELECT * FROM checkins ORDER BY id').all().map((r) => ({ ...r }));
    const othersBefore = old.prepare("SELECT * FROM habits WHERE id != 'journal' ORDER BY sort_order").all().map((r) => ({ ...r }));
    const weeklyBefore = old.prepare('SELECT * FROM weekly_progress ORDER BY habit_id, week').all().map((r) => ({ ...r }));
    old.close();

    const db = openDatabase(path);
    assert.equal(ticksBefore.filter((r) => r.habit_id === 'journal').length, 2);
    assert.deepEqual(db.prepare('SELECT * FROM checkins ORDER BY id').all().map((r) => ({ ...r })), ticksBefore);
    assert.deepEqual(db.prepare("SELECT * FROM habits WHERE id != 'journal' ORDER BY sort_order").all().map((r) => ({ ...r })), othersBefore);
    assert.deepEqual(db.prepare('SELECT * FROM weekly_progress ORDER BY habit_id, week').all().map((r) => ({ ...r })), weeklyBefore);
    const journal = db.prepare("SELECT name, archived_at FROM habits WHERE id = 'journal'").get()!;
    assert.equal(journal.name, 'Journaling');
    assert.match(String(journal.archived_at), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    // The checklist, what is left tonight and the chat's habit list leave it out, and it takes no new tick.
    now = new Date('2026-12-17T10:00:00Z'); // Thu 9 PM
    const after = createHabitService({ db, now: () => now });
    assert.deepEqual(after.today().habits.map((h) => h.id), FIVE_HABITS);
    assert.deepEqual(after.status().left.map((h) => h.id), FIVE_HABITS.filter((id) => id !== 'gym'));
    assert.deepEqual(after.habitList().map((h) => h.id), FIVE_HABITS);
    assert.throws(() => after.checkIn('tap', 'journal'), /No habit called 'journal'/);
    // The other habits read the same ticks: gym met at 2, three job applications, a streak of 3.
    const habit = (id: string) => after.today().habits.find((h) => h.id === id)!;
    assert.deepEqual([habit('gym').week, habit('gym').met], [2, true]);
    assert.deepEqual([habit('job-applications').week, habit('job-applications').remaining], [3, 2]);
    assert.deepEqual(after.today().streak, { current: 3, best: 3, doneTonight: false });
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
