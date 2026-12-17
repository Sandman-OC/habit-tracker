/**
 * The few SQLite calls the habit code makes, so the same service, migrations
 * and data reader run on Node's node:sqlite (the VPS) and on a Cloudflare
 * Durable Object's storage (the public demo). Node's DatabaseSync already has
 * this shape; the demo wraps ctx.storage.sql in it.
 */
export type SqlValue = null | number | bigint | string | Uint8Array;
export type SqlRow = Record<string, SqlValue>;

export interface SqlStatement {
  get(...params: SqlValue[]): SqlRow | undefined;
  all(...params: SqlValue[]): SqlRow[];
  run(...params: SqlValue[]): unknown;
}

export interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
}

/**
 * Runs fn as one transaction: all its writes land or none do, and a thrown
 * error undoes them and is rethrown.
 */
export type Transaction = <T>(fn: () => T) => T;

/**
 * A Transaction made of SQL statements, for node:sqlite. BEGIN IMMEDIATE takes
 * the write lock at once, so a second connection cannot slip a write between
 * a tick's counts and its insert. A Durable Object refuses BEGIN; it passes
 * ctx.storage.transactionSync instead.
 */
export function sqlTransaction(db: SqlDatabase, begin: 'BEGIN' | 'BEGIN IMMEDIATE' = 'BEGIN IMMEDIATE'): Transaction {
  return <T>(fn: () => T): T => {
    db.exec(begin);
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
}
