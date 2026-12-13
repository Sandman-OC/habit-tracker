import { Hono } from 'hono';
import type { DatabaseSync } from 'node:sqlite';
import { HabitError, SOURCES, STREAK_HABIT, type HabitService, type Source } from './service.ts';
import { handleMcpRequest } from './mcp.ts';

/** Every route the server answers. The dashboard will be served at / in a later part. */
export function createApp(service: HabitService, db: DatabaseSync) {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HabitError) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Internal error' }, 500);
  });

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

  app.post('/api/celebrations/:id/seen', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id < 1) throw new HabitError(400, 'id must be a positive whole number.');
    return c.json(service.markSeen(id));
  });

  app.get('/api/history', (c) => c.json(service.history(c.req.query('habit') ?? STREAK_HABIT)));

  app.post('/mcp', (c) => handleMcpRequest(service, c.req.raw));
  // The server keeps no MCP sessions, so it has no event stream to offer on GET
  // and no session to end on DELETE. Answering 405 tells MCP clients not to
  // open a stream; a stream that closes at once makes them reconnect every second.
  app.on(['GET', 'DELETE'], '/mcp', (c) =>
    c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }, 405, { Allow: 'POST' }),
  );

  return app;
}
