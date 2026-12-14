import type { DatabaseSync } from 'node:sqlite';
import { weekOf } from '@habit/shared';
import { openDatabase } from '../src/db.ts';
import { createHabitService, type Source } from '../src/service.ts';
import { createApp } from '../src/app.ts';

/**
 * A fresh in-memory database run through the real migrations, with a clock the
 * test moves by hand. Instants are written in UTC with their Sydney local time
 * beside them, so each test reads as the evening it describes.
 */
export function setup(startUtc: string, allowedSources?: Source[]) {
  let current = new Date(startUtc);
  const db = openDatabase(':memory:');
  const service = createHabitService({ db, now: () => current, allowedSources });
  const app = createApp(service, db);
  return {
    db,
    service,
    app,
    at(utc: string) {
      current = new Date(utc);
    },
    rowCount(): number {
      return Number(db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n);
    },
  };
}

/**
 * Writes a past evening check-in straight into the database, as migration 0002
 * shapes it: the night's first tick, counted in its Monday week. Seeding this
 * way lets a test start from a long streak without walking the clock.
 */
export function seedCheckIn(db: DatabaseSync, night: string, opts: { source?: Source; seen?: boolean; checkedAt?: string } = {}) {
  const checkedAt = opts.checkedAt ?? `${night}T10:00:00.000Z`;
  const week = weekOf(night);
  db.prepare(
    `INSERT INTO checkins (habit_id, day, seq, week, week_seq, target_count, period, extra, checked_at, source, celebrated_at)
     VALUES ('check-in', ?, 1, ?, (SELECT COUNT(*) + 1 FROM checkins WHERE habit_id = 'check-in' AND week = ?), 1, 'day', 0, ?, ?, ?)`,
  ).run(night, week, week, checkedAt, opts.source ?? 'chat', opts.seen === false ? null : checkedAt);
}
