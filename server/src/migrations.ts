import { sqlTransaction, type SqlDatabase, type Transaction } from './sql.ts';

export interface MigrationFile {
  version: number;
  /** The file's name, such as 0001_create_habits_and_checkins.sql. */
  name: string;
  sql: string;
}

export interface AppliedMigration {
  version: number;
  name: string;
}

/** The version a migration file's name carries, or null when the name is not NNNN_words.sql. */
export function migrationVersion(name: string): number | null {
  const match = /^(\d+)_.+\.sql$/.exec(name);
  return match ? Number(match[1]) : null;
}

/**
 * Applies every migration the database has not seen yet, in number order,
 * each inside its own transaction. Applied files are recorded in
 * schema_migrations and never run twice, so a migration file must never be
 * edited once it has shipped: add a new number instead.
 */
export function applyMigrations(
  db: SqlDatabase,
  files: readonly MigrationFile[],
  transaction: Transaction = sqlTransaction(db, 'BEGIN'),
): AppliedMigration[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);
  const done = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => Number(r.version)),
  );
  const applied: AppliedMigration[] = [];
  for (const file of [...files].sort((a, b) => a.version - b.version)) {
    if (done.has(file.version)) continue;
    try {
      transaction(() => {
        db.exec(file.sql);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
          file.version,
          file.name,
          new Date().toISOString(),
        );
      });
    } catch (err) {
      throw new Error(`Migration ${file.name} failed: ${(err as Error).message}`, { cause: err });
    }
    applied.push({ version: file.version, name: file.name });
  }
  return applied;
}
