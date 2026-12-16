import { test as base, type Request as PageRequest } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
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

type App = ReturnType<typeof createApp>;

/**
 * Each server's origin, for the page's routes to find its app. Servers never
 * listen: an origin's port only keeps each server's origin, and so its
 * storage, apart.
 */
const apps = new Map<string, App>();
let nextPort = 40_000;

/** Answers a page's request from the app in this process, as route.fulfill takes it. */
async function answer(app: App, request: PageRequest) {
  const method = request.method();
  const body = method === 'GET' || method === 'HEAD' ? undefined : request.postDataBuffer();
  const res = await app.fetch(
    new Request(request.url(), { method, headers: await request.allHeaders(), body: body ? new Uint8Array(body) : undefined }),
  );
  const headers: Record<string, string> = {};
  res.headers.forEach((value, name) => (headers[name] = value));
  return { status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) };
}

/**
 * Playwright's test, with every page's requests to 127.0.0.1 answered in this
 * process by the habit server they name, so WebKit opens no socket. On the
 * test PC an antivirus's network filter sometimes holds every loopback socket
 * call for 10 to 30 s, which stalled tests and the dashboard's first load.
 * A request to a closed server's origin, or to one never started, is refused,
 * as an unanswered port would be, without going to the network.
 */
export const test = base.extend<{ habitRoutes: void }>({
  habitRoutes: [
    async ({ context }, use) => {
      await context.route(
        (url) => url.hostname === '127.0.0.1',
        async (route) => {
          const app = apps.get(new URL(route.request().url()).origin);
          if (!app) return route.abort('connectionrefused');
          await route.fulfill(await answer(app, route.request()));
        },
      );
      await use();
      // A request the page sent as the test ended can still be in the app; its
      // page is gone by the time the answer comes back.
      await context.unrouteAll({ behavior: 'ignoreErrors' });
    },
    { auto: true },
  ],
});

/**
 * The real habit server (routes, service, migrations and the built dashboard)
 * on an in-memory database seeded with a streak, and a clock fixed at the
 * fixture's instant. Nothing in the API is stubbed. It answers pages through
 * the routes of the test exported above, never over TCP.
 */
export type HabitServer = Awaited<ReturnType<typeof startHabitServer>>;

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
  const url = `http://127.0.0.1:${nextPort++}`;
  apps.set(url, app);
  return {
    url,
    /** The app itself, for a test to ask it directly, as app.request('/api/today'). */
    app,
    /** Answers a page's request from the app, for a page route that holds or changes the answer. */
    fetch: (request: PageRequest) => answer(app, request),
    service,
    setNow(utc: string) {
      current = new Date(utc);
    },
    async close() {
      apps.delete(url);
      dataDb?.close();
      db.close();
      if (dir) rmSync(dir, { recursive: true, force: true });
    },
  };
}
