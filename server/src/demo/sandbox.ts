import { Hono } from 'hono';
import { answerError, createApi } from '../api.ts';
import { createDataReader } from '../data.ts';
import { applyMigrations, type MigrationFile } from '../migrations.ts';
import { createHabitService } from '../service.ts';
import type { SqlDatabase, Transaction } from '../sql.ts';
import { seedDemo } from './seed.ts';

export interface SandboxOptions {
  db: SqlDatabase;
  transaction: Transaction;
  migrations: readonly MigrationFile[];
  /** The clock; tests pass a fixed instant. */
  now?: () => Date;
}

/**
 * One visitor's demo: the real API over their own database, which starts as
 * six weeks of made-up history, plus POST /api/demo/reset. It names no
 * Cloudflare or Node module, so tests run it on node:sqlite and the demo's
 * Durable Object runs it on its own storage.
 */
export function createSandbox({ db, transaction, migrations, now = () => new Date() }: SandboxOptions) {
  /** Brings an empty database to the seeded demo; a database already filled is left as it is. */
  function fill() {
    applyMigrations(db, migrations, transaction);
    // Seeded by whether it has ticks, not by whether this call migrated, so a
    // seed that failed after the migrations committed runs again next time. A
    // seeded sandbox never empties: only tonight's ticks can be taken back.
    if (!db.prepare('SELECT 1 FROM checkins LIMIT 1').get()) seedDemo(db, transaction, now());
  }

  /** Drops every table and view the app made, leaving SQLite's and Cloudflare's own. */
  function wipe() {
    const objects = db
      .prepare(
        `SELECT name, type, (SELECT COUNT(*) FROM pragma_foreign_key_list(name)) AS refs FROM sqlite_schema
         WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
           AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'`,
      )
      .all()
      .map((r) => ({ name: String(r.name), type: String(r.type), refs: Number(r.refs) }))
      // Views first, then tables that point at others, so no foreign key is
      // left pointing at a dropped table.
      .sort((a, b) => Number(a.type === 'table') - Number(b.type === 'table') || b.refs - a.refs);
    transaction(() => {
      for (const o of objects) db.exec(`DROP ${o.type === 'view' ? 'VIEW' : 'TABLE'} "${o.name.replaceAll('"', '""')}"`);
    });
  }

  // node:sqlite prepares the service's statements at once, so its tables
  // must exist first.
  fill();
  const service = createHabitService({ db, transaction, now });

  const app = new Hono();
  app.onError(answerError);
  app.post('/api/demo/reset', (c) => {
    wipe();
    fill();
    return c.json({ ok: true });
  });
  app.route('/', createApi(service, db, { data: createDataReader(db) }));

  return { app, fill };
}

export type Sandbox = ReturnType<typeof createSandbox>;
