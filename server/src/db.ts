import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { applyMigrations, migrationVersion, type AppliedMigration, type MigrationFile } from './migrations.ts';
import type { Transaction } from './sql.ts';

export type { AppliedMigration };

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

/**
 * Opens the database file a second time, read-only, for the data page. SQLite
 * itself then refuses every write on this connection, so no route that reads
 * through it can change a habit or a tick, whatever its SQL says. The main
 * connection must have opened and migrated the file first: a read-only
 * connection cannot create it.
 */
export function openReadOnly(path: string): DatabaseSync {
  const db = new DatabaseSync(path, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

/** Every numbered .sql file in the folder, read in full. */
export function readMigrations(migrationsDir = MIGRATIONS_DIR): MigrationFile[] {
  return readdirSync(migrationsDir).flatMap((name) => {
    const version = migrationVersion(name);
    return version === null ? [] : [{ version, name, sql: readFileSync(join(migrationsDir, name), 'utf8') }];
  });
}

/** Applies the folder's migrations the database has not seen yet; see applyMigrations. */
export function migrate(db: DatabaseSync, migrationsDir = MIGRATIONS_DIR, transaction?: Transaction): AppliedMigration[] {
  return applyMigrations(db, readMigrations(migrationsDir), transaction);
}
