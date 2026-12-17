import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { HabitService } from './service.ts';
import { handleMcpRequest } from './mcp.ts';
import { createDataReader } from './data.ts';
import { answerError, createApi } from './api.ts';

export interface AppOptions {
  /** The built dashboard folder (web/dist); without it / answers a short note. */
  webRoot?: string;
  /** A read-only connection to the same database file, for the data page; without it /api/data answers 503. */
  dataDb?: DatabaseSync;
}

/** Every route the VPS server answers: the dashboard at /, the API at /api, MCP at /mcp. */
export function createApp(service: HabitService, db: DatabaseSync, { webRoot, dataDb }: AppOptions = {}) {
  const app = new Hono();
  app.onError(answerError);

  app.route('/', createApi(service, db, { data: dataDb ? createDataReader(dataDb) : null }));

  app.post('/mcp', (c) => handleMcpRequest(service, c.req.raw));
  // The server keeps no MCP sessions, so it has no event stream to offer on GET
  // and no session to end on DELETE. Answering 405 tells MCP clients not to
  // open a stream; a stream that closes at once makes them reconnect every second.
  app.on(['GET', 'DELETE'], '/mcp', (c) =>
    c.json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }, 405, { Allow: 'POST' }),
  );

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
