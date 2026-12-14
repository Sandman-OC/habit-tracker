import { serve } from '@hono/node-server';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addDays, nightOf, weekOf } from '@habit/shared';
import { openDatabase } from '../../server/src/db.ts';
import { openReadOnly } from '../../server/src/data.ts';
import { createHabitService } from '../../server/src/service.ts';
import { createApp } from '../../server/src/app.ts';

export interface Fixture {
  /** The instant the server and the page both read as now, in UTC. */
  now: string;
  /** The streak's length in nights, ending tonight when checkedTonight, else last night. */
  streak: number;
  checkedTonight: boolean;
  /** How tonight's check-in was made; a chat check-in leaves its reward sealed. */
  tonightSource?: 'chat' | 'tap';
  /** Older nights checked in before a gap, so totals and best differ from the streak. */
  earlierRun?: number;
  /**
   * Keep the database in a file in a fresh temporary folder, with the data
   * page's read-only connection on it, as on the VPS. A second connection
   * cannot see an in-memory database, so /data needs this.
   */
  onDisk?: boolean;
}

/**
 * The real habit server (routes, service, migrations and the built dashboard)
 * on an in-memory database seeded with a streak, and a clock fixed at the
 * fixture's instant. Nothing in the API is stubbed.
 */
export async function startHabitServer(f: Fixture) {
  let current = new Date(f.now);
  const dir = f.onDisk ? mkdtempSync(join(tmpdir(), 'habit-e2e-')) : null;
  const dbPath = dir ? join(dir, 'habit.db') : ':memory:';
  const db = openDatabase(dbPath);
  const dataDb = dir ? openReadOnly(dbPath) : undefined;
  const tonight = nightOf(current);
  const last = f.checkedTonight ? tonight : addDays(tonight, -1);
  const insert = db.prepare(
    `INSERT INTO checkins (habit_id, day, seq, week, week_seq, target_count, period, checked_at, source, celebrated_at)
     VALUES ('check-in', ?, 1, ?, (SELECT COUNT(*) + 1 FROM checkins WHERE habit_id = 'check-in' AND week = ?), 1, 'day', ?, ?, ?)`,
  );
  // A night's check-in at 9 PM Sydney summer time; earlier rewards were already seen.
  const row = (night: string, source: string, seen: boolean) =>
    insert.run(night, weekOf(night), weekOf(night), `${night}T10:00:00.000Z`, source, seen ? `${night}T10:00:05.000Z` : null);
  if (f.earlierRun) {
    const runEnd = addDays(last, -f.streak - 3);
    for (let i = f.earlierRun - 1; i >= 0; i--) row(addDays(runEnd, -i), 'chat', true);
  }
  for (let i = f.streak - 1; i >= 0; i--) {
    const night = addDays(last, -i);
    const isTonight = night === tonight;
    row(night, isTonight ? (f.tonightSource ?? 'chat') : 'chat', !isTonight);
  }

  const service = createHabitService({ db, now: () => current });
  const app = createApp(service, db, { webRoot: join(import.meta.dirname, '..', 'dist'), dataDb });
  // Only the clients close idle connections here. By default Node closes one
  // after about 6 idle seconds, and it runs that timer before it reads a
  // request that arrived meanwhile. This server shares the test worker's event
  // loop, which is often busy while WebKit draws in software, so a request sent
  // just then would be reset: "Load failed" for a tap in the page, ECONNRESET in
  // page.request.
  const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1', serverOptions: { keepAliveTimeout: 0 } }) as Server;
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    service,
    setNow(utc: string) {
      current = new Date(utc);
    },
    async close() {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      // With no idle timeout, a connection whose request was still in flight
      // when close() began would stay open, and close() would wait forever.
      server.closeAllConnections();
      await closed;
      dataDb?.close();
      db.close();
      if (dir) rmSync(dir, { recursive: true, force: true });
    },
  };
}
