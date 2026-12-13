// Intent (approved plan): numbered migrations create the tables and seed the
// one daily habit; restarting the server must not re-run them or lose rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, openDatabase } from '../src/db.ts';

test('a database file keeps its rows and migrations across reopening', () => {
  const dir = mkdtempSync(join(tmpdir(), 'habit-migrations-'));
  try {
    const path = join(dir, 'habit.db');
    const first = openDatabase(path);
    first.prepare("INSERT INTO checkins (habit_id, day, checked_at, source) VALUES ('check-in', '2026-12-13', '2026-12-13T09:00:00.000Z', 'chat')").run();
    first.close();

    const second = openDatabase(path);
    assert.deepEqual(migrate(second), []);
    assert.deepEqual(
      second.prepare('SELECT version, name FROM schema_migrations').all().map((r) => ({ ...r })),
      [{ version: 1, name: '0001_create_habits_and_checkins.sql' }],
    );
    assert.equal(Number(second.prepare('SELECT COUNT(*) AS n FROM habits').get()!.n), 1);
    assert.equal(Number(second.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n), 1);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the database itself refuses a second row for the same habit and night', () => {
  const db = openDatabase(':memory:');
  const insert = db.prepare("INSERT INTO checkins (habit_id, day, checked_at, source) VALUES ('check-in', '2026-12-13', ?, 'chat')");
  insert.run('2026-12-13T09:00:00.000Z');
  assert.throws(() => insert.run('2026-12-13T10:00:00.000Z'), /UNIQUE constraint failed/);
});
