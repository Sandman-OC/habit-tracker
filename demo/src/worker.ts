import { DurableObject } from 'cloudflare:workers';
import { createSandbox, type Sandbox } from '../../server/src/demo/sandbox.ts';
import type { SqlDatabase, SqlRow, SqlValue } from '../../server/src/sql.ts';
import { MIGRATIONS } from './migrations.generated.ts';

export interface Env {
  ASSETS: Fetcher;
  SANDBOX: DurableObjectNamespace<DemoSandbox>;
  /** Seconds after a sandbox's last visit before it is deleted; 24 hours unless set. */
  DEMO_IDLE_SECONDS?: string;
}

const COOKIE = 'demo_sandbox';
const ID_PATTERN = /^[0-9a-f]{32}$/;
const DAY_SECONDS = 24 * 60 * 60;

/** ctx.storage.sql in the shape the habit code calls, which is node:sqlite's. */
function durableSql(sql: SqlStorage): SqlDatabase {
  // The habit tables hold no blobs, which the Durable Object would return as
  // ArrayBuffer where node:sqlite returns Uint8Array.
  const rows = (query: string, params: SqlValue[]) => sql.exec(query, ...params).toArray() as SqlRow[];
  return {
    exec(query) {
      sql.exec(query);
    },
    prepare(query) {
      return {
        get: (...params) => rows(query, params)[0],
        all: (...params) => rows(query, params),
        run: (...params) => rows(query, params),
      };
    },
  };
}

/** One visitor's sandbox: their own SQLite database, made and seeded on their first /api call. */
export class DemoSandbox extends DurableObject<Env> {
  private readonly sandbox: Sandbox;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sandbox = createSandbox({
      db: durableSql(ctx.storage.sql),
      // A Durable Object refuses BEGIN and COMMIT; this is its transaction.
      transaction: (fn) => ctx.storage.transactionSync(fn),
      migrations: MIGRATIONS,
    });
  }

  override async fetch(request: Request): Promise<Response> {
    // Filling is a no-op once the sandbox has its data, and refills it after
    // the idle alarm deleted everything or a fill or reset stopped partway.
    this.sandbox.fill();
    const idle = Number(this.env.DEMO_IDLE_SECONDS ?? DAY_SECONDS);
    await this.ctx.storage.setAlarm(Date.now() + idle * 1000);
    return this.sandbox.app.fetch(request);
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

function sandboxId(request: Request): string | null {
  const cookies = request.headers.get('cookie') ?? '';
  for (const part of cookies.split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && value && ID_PATTERN.test(value)) return value;
  }
  return null;
}

function setCookie(response: Response, id: string, request: Request): Response {
  const out = new Response(response.body, response);
  // Secure only over https: WebKit drops a Secure cookie on http://localhost,
  // where npm run demo serves.
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  out.headers.append('Set-Cookie', `${COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAY_SECONDS}${secure}`);
  return out;
}

/** Marks the dashboard page as the demo, so it shows the demo bar; the VPS's page never has it. */
function markDemo(page: Response): Response {
  return new HTMLRewriter()
    .on('head', {
      element(head) {
        head.append('<meta name="habit-demo" content="made-up data">', { html: true });
      },
    })
    .transform(page);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // The demo has no chat: its MCP endpoint does not exist.
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }

    const known = sandboxId(request);
    // The page gets its cookie before it calls the API, so the dashboard's
    // first calls, sent together, all reach one sandbox.
    const id = known ?? crypto.randomUUID().replaceAll('-', '');
    let response: Response;
    if (url.pathname.startsWith('/api/') && !known) {
      // Making and seeding a sandbox writes several hundred rows, so only a
      // call carrying the page's cookie gets one. Without this, a client that
      // drops cookies would seed a new sandbox on every call and spend the
      // free plan's daily writes for every visitor. The cookie set below lets
      // the next call through.
      response = Response.json({ error: 'Reload the page to start the demo.' }, { status: 428 });
    } else if (url.pathname.startsWith('/api/')) {
      response = await env.SANDBOX.get(env.SANDBOX.idFromName(id)).fetch(request);
    } else {
      response = await env.ASSETS.fetch(request);
      if ((response.headers.get('content-type') ?? '').startsWith('text/html')) response = markDemo(response);
    }
    // Every answer renews the cookie, so it lasts as long as the sandbox: a
    // day after the last visit.
    return setCookie(response, id, request);
  },
} satisfies ExportedHandler<Env>;
