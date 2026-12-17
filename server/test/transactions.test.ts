// Intent (approved plan for the public demo): the service and the migrations
// write through a transaction function the caller passes, because a Durable
// Object refuses BEGIN and gives ctx.storage.transactionSync instead; without
// one they keep BEGIN IMMEDIATE (ticks) and BEGIN (migrations) as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate, MIGRATIONS_DIR, readMigrations } from '../src/db.ts';
import { createHabitService, HabitError } from '../src/service.ts';
import { sqlTransaction, type Transaction } from '../src/sql.ts';

const SUNDAY_EVENING = new Date('2026-12-13T09:00:00Z'); // 8:00 PM Sun 13 Dec AEDT

/** A transaction that records each call and runs it as SQL, so its writes are real. */
function recorded(db: DatabaseSync) {
  const calls: string[] = [];
  const real = sqlTransaction(db);
  const transaction: Transaction = (fn) => {
    calls.push('transaction');
    return real(fn);
  };
  return { calls, transaction };
}

test('migrate runs each migration file through the transaction it is given', () => {
  const db = new DatabaseSync(':memory:');
  const t = recorded(db);
  const applied = migrate(db, MIGRATIONS_DIR, t.transaction);
  assert.equal(applied.length, readMigrations().length);
  assert.equal(t.calls.length, applied.length);
});

test('a tick and a take-back each write through the transaction the service is given', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  const t = recorded(db);
  const service = createHabitService({ db, transaction: t.transaction, now: () => SUNDAY_EVENING });
  const tick = service.checkIn('tap');
  assert.equal(t.calls.length, 1);
  service.takeBack(tick.checkin.id);
  assert.equal(t.calls.length, 2);
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n), 0);
});

test('an error inside the given transaction leaves no tick behind', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  const real = sqlTransaction(db);
  // Runs the tick's writes, then fails before the transaction ends, as a lost write would.
  const failing: Transaction = (fn) =>
    real(() => {
      fn();
      throw new HabitError(503, 'storage went away');
    });
  const service = createHabitService({ db, transaction: failing, now: () => SUNDAY_EVENING });
  assert.throws(() => service.checkIn('tap'), /storage went away/);
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM checkins').get()!.n), 0);
});
