import { Hono, type Context } from 'hono';
import { HabitError, SOURCES, STREAK_HABIT, type HabitService, type Source } from './service.ts';
import type { DataReader } from './data.ts';
import type { SqlDatabase } from './sql.ts';

function positiveId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new HabitError(400, 'id must be a positive whole number.');
  return id;
}

/** Answers a HabitError with its status and message, and anything else with a bare 500. */
export function answerError(err: Error, c: Context) {
  if (err instanceof HabitError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'Internal error' }, 500);
}

export interface ApiOptions {
  /** The data page's reader; without it /api/data answers 503. */
  data?: DataReader | null;
}

/**
 * The dashboard's API under /api, with no static files, MCP or Node-only
 * module, so the VPS server and the demo's Cloudflare Worker share it. An
 * unknown /api path answers 404 here, so a caller's own /api routes go on its
 * app before it mounts this one.
 */
export function createApi(service: HabitService, db: SqlDatabase, { data = null }: ApiOptions = {}) {
  const app = new Hono();
  app.onError(answerError);

  app.get('/api/health', (c) => {
    const row = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get();
    return c.json({ ok: true, database: 'ok', schemaVersion: Number(row?.version ?? 0), time: new Date().toISOString() });
  });

  app.get('/api/today', (c) => c.json(service.today()));

  app.post('/api/checkins', async (c) => {
    let body: { source?: unknown; habitId?: unknown };
    try {
      body = await c.req.json();
    } catch {
      throw new HabitError(400, 'Send a JSON body such as {"source": "tap"}.');
    }
    if (typeof body.source !== 'string' || !SOURCES.includes(body.source as Source)) {
      throw new HabitError(400, `source must be one of: ${SOURCES.join(', ')}.`);
    }
    if (body.habitId !== undefined && typeof body.habitId !== 'string') {
      throw new HabitError(400, 'habitId must be a string.');
    }
    const r = service.checkIn(body.source as Source, body.habitId ?? STREAK_HABIT);
    return c.json(r, r.alreadyCheckedIn ? 200 : 201);
  });

  app.delete('/api/checkins/:id', (c) => c.json(service.takeBack(positiveId(c.req.param('id')))));

  app.post('/api/celebrations/:id/seen', (c) => c.json(service.markSeen(positiveId(c.req.param('id')))));

  app.get('/api/history', (c) => c.json(service.history(c.req.query('habit') ?? STREAK_HABIT)));

  // The data page only reads: these are its only routes, all GET. On the VPS
  // they read through a read-only connection.
  const dataReader = () => {
    if (!data) throw new HabitError(503, 'The data page has no read-only connection.');
    return data;
  };
  app.get('/api/data/ticks', (c) => c.json(dataReader().ticks()));
  app.get('/api/data/tables', (c) => c.json({ tables: dataReader().list() }));
  app.get('/api/data/tables/:name', (c) => {
    const raw = c.req.query('page');
    return c.json(dataReader().page(c.req.param('name'), raw === undefined ? 1 : Number(raw)));
  });

  app.all('/api/*', (c) => c.json({ error: 'No such API route.' }, 404));

  return app;
}
