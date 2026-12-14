import { DatabaseSync } from 'node:sqlite';
import { HabitError } from './service.ts';

export const DATA_PAGE_SIZE = 100;

export type DataKind = 'table' | 'view';
export type DataValue = string | number | null;

export interface DataObject {
  name: string;
  kind: DataKind;
  rows: number;
}

export interface DataPage {
  name: string;
  kind: DataKind;
  columns: string[];
  /** Each row's values in the order of columns. */
  rows: DataValue[][];
  /** Rows in the whole table or view, not just this page. */
  total: number;
  page: number;
  pageSize: number;
  pages: number;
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

// Columns that say when a view's row happened, most precise first. A view has
// no rowid to say which row came last, so newest first sorts by the first of
// these it has.
const TIME_COLUMNS = ['checked_at', 'applied_at', 'day', 'week'];

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

function value(v: unknown): DataValue {
  if (v === null || typeof v === 'string' || typeof v === 'number') return v;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return `<${v.byteLength}-byte blob>`;
  return String(v);
}

/** The data page's reads: which tables and views exist, and one page of one of them. */
export function createDataReader(db: DatabaseSync) {
  function objects(): { name: string; kind: DataKind; withoutRowid: boolean }[] {
    // sqlite_schema lists every table, view, index and trigger; names starting
    // sqlite_ are SQLite's own bookkeeping, such as sqlite_sequence.
    const rows = db
      .prepare(
        `SELECT name, type FROM sqlite_schema
         WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
         ORDER BY type, name`,
      )
      .all();
    const withoutRowid = new Set(
      db
        .prepare(`SELECT name FROM pragma_table_list WHERE schema = 'main' AND wr = 1`)
        .all()
        .map((r) => String(r.name)),
    );
    return rows.map((r) => ({ name: String(r.name), kind: r.type as DataKind, withoutRowid: withoutRowid.has(String(r.name)) }));
  }

  const count = (name: string) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${quote(name)}`).get()!.n);

  return {
    list(): DataObject[] {
      return objects().map(({ name, kind }) => ({ name, kind, rows: count(name) }));
    },

    page(name: string, page = 1): DataPage {
      // The name reaches SQL only after it matches a listed table or view, so
      // a request can never name SQLite's own tables or smuggle in SQL.
      const found = objects().find((o) => o.name === name);
      if (!found) throw new HabitError(404, `No table or view called '${name}'.`);
      if (!Number.isInteger(page) || page < 1) throw new HabitError(400, 'page must be a positive whole number.');

      const columns = db
        .prepare('SELECT name FROM pragma_table_info(?)')
        .all(name)
        .map((r) => String(r.name));
      let order: string;
      let from = quote(name);
      if (found.kind === 'table' && !found.withoutRowid) {
        order = 'rowid DESC';
      } else {
        from = `(SELECT *, ROW_NUMBER() OVER () AS "__n" FROM ${quote(name)})`;
        const time = TIME_COLUMNS.find((c) => columns.includes(c));
        order = time ? `${quote(time)} DESC, "__n" DESC` : '"__n" DESC';
      }
      const list = columns.map(quote).join(', ');
      const rows = db
        .prepare(`SELECT ${list} FROM ${from} ORDER BY ${order} LIMIT ? OFFSET ?`)
        .all(DATA_PAGE_SIZE, (page - 1) * DATA_PAGE_SIZE)
        .map((r) => columns.map((c) => value(r[c])));
      const total = count(name);
      return {
        name,
        kind: found.kind,
        columns,
        rows,
        total,
        page,
        pageSize: DATA_PAGE_SIZE,
        pages: Math.max(1, Math.ceil(total / DATA_PAGE_SIZE)),
      };
    },
  };
}

export type DataReader = ReturnType<typeof createDataReader>;
