import { serve } from '@hono/node-server';
import { join, resolve } from 'node:path';
import { openDatabase } from './db.ts';
import { openReadOnly } from './data.ts';
import { createHabitService, SOURCES, type Source } from './service.ts';
import { createApp } from './app.ts';

/**
 * Settings come from environment variables so the same code runs on the PC
 * and on the VPS:
 *   PORT                  default 8787
 *   HOST                  default 127.0.0.1 (only this machine; Tailscale serve forwards to it)
 *   HABIT_DB_PATH         default server/data/habit.db
 *   HABIT_CHECKIN_SOURCES default "chat,tap"; "chat" turns phone taps off
 *   HABIT_WEB_DIR         default web/dist (the dashboard "npm run build" makes)
 */
function readSources(raw: string | undefined): Source[] {
  const list = (raw ?? 'chat,tap').split(',').map((s) => s.trim()).filter(Boolean);
  for (const s of list) {
    if (!SOURCES.includes(s as Source)) throw new Error(`HABIT_CHECKIN_SOURCES has unknown source '${s}'.`);
  }
  if (list.length === 0) throw new Error('HABIT_CHECKIN_SOURCES must name at least one source.');
  return list as Source[];
}

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '127.0.0.1';
const dbPath = resolve(process.env.HABIT_DB_PATH ?? join(import.meta.dirname, '..', 'data', 'habit.db'));
const allowedSources = readSources(process.env.HABIT_CHECKIN_SOURCES);
const webRoot = resolve(process.env.HABIT_WEB_DIR ?? join(import.meta.dirname, '..', '..', 'web', 'dist'));

const db = openDatabase(dbPath);
// Opened after openDatabase, which creates and migrates the file.
const dataDb = openReadOnly(dbPath);
const service = createHabitService({ db, allowedSources });
const app = createApp(service, db, { webRoot, dataDb });

const server = serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`habit server listening on http://${info.address}:${info.port} (database ${dbPath}, check-ins by ${allowedSources.join(' or ')})`);
});

function shutdown() {
  server.close(() => {
    dataDb.close();
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
