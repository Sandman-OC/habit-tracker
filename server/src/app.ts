import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { HabitError, SOURCES, STREAK_HABIT, type HabitService, type Source } from './service.ts';
import { handleMcpRequest } from './mcp.ts';
import { createDataReader } from './data.ts';

export interface AppOptions {
  /** The built dashboard folder (web/dist); without it / answers a short note. */
  webRoot?: string;
  /** A read-only connection to the same database file, for the data page; without it /api/data answers 503. */
  dataDb?: DatabaseSync;
}

function positiveId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new HabitError(400, 'id must be a positive whole number.');
  return id;
}

/** Every route the server answers: the dashboard at /, the API at /api, MCP at /mcp. */
export function createApp(service: HabitService, db: DatabaseSync, { webRoot, dataDb }: AppOptions = {}) {
  const app = new Hono();
  const data = dataDb ? createDataReader(dataDb) : null;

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

  app.delete('/api/checkins/:id', (c) => c.json(service.takeBack(positiveId(c.req.param('id')))));

  app.post('/api/celebrations/:id/seen', (c) => c.json(service.markSeen(positiveId(c.req.param('id')))));

  app.get('/api/history', (c) => c.json(service.history(c.req.query('habit') ?? STREAK_HABIT)));

  // The data page only reads: these are its only routes, all GET, and all
  // read through the read-only connection.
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

  app.post('/mcp', (c) => handleMcpRequest(service, c.req.raw));
  // The server keeps no MCP sessions, so it has no event stream to offer on GET
  // and no session to end on DELETE. Answering 405 tells MCP clients not to
  // open a stream; a stream that closes at once makes them reconnect every second.
  app.on(['GET', 'DELETE'], '/mcp', (c) =>
    c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }, 405, { Allow: 'POST' }),
  );

  app.all('/api/*', (c) => c.json({ error: 'No such API route.' }, 404));

  if (webRoot && existsSync(join(webRoot, 'index.html'))) {
    app.use('*', async (c, next) => {
      await next();
      if (c.res.status !== 200) return;
      // Vite names built assets by their content hash, so a new build gets new
      // names and a phone can keep old ones forever. index.html and the
      // manifest keep their names, so the phone must ask for them every time
      // or it keeps opening yesterday's dashboard.
      c.header('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    });
    app.use('*', serveStatic({ root: webRoot }));
    // Unknown paths open the dashboard too, so a home-screen link never lands on a 404.
    app.get('*', serveStatic({ root: webRoot, path: 'index.html' }));
  } else {
    app.get('/', (c) => c.text('The dashboard is not built yet. Run "npm run build", then restart the server.', 503));
  }

  return app;
}
