import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations');

/** Opens (or creates) the database file and brings its shape up to date. */
export function openDatabase(path: string, migrationsDir = MIGRATIONS_DIR): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // WAL lets the dashboard read while a check-in writes; busy_timeout waits out
  // a brief lock instead of failing the request.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db, migrationsDir);
  return db;
}

export interface AppliedMigration {
  version: number;
  name: string;
}

/**
 * Applies every numbered .sql file in the folder that the database has not
 * seen yet, in number order, each inside its own transaction. Applied files
 * are recorded in schema_migrations and never run twice, so a migration file
 * must never be edited once it has shipped: add a new number instead.
 */
export function migrate(db: DatabaseSync, migrationsDir = MIGRATIONS_DIR): AppliedMigration[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);
  const done = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => Number(r.version)),
  );
  const files = readdirSync(migrationsDir)
    .map((name) => ({ name, match: /^(\d+)_.+\.sql$/.exec(name) }))
    .filter((f) => f.match)
    .map((f) => ({ name: f.name, version: Number(f.match![1]) }))
    .sort((a, b) => a.version - b.version);

  const applied: AppliedMigration[] = [];
  for (const file of files) {
    if (done.has(file.version)) continue;
    const sql = readFileSync(join(migrationsDir, file.name), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        file.version,
        file.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${file.name} failed: ${(err as Error).message}`, { cause: err });
    }
    applied.push(file);
  }
  return applied;
}
