// Intent (the owner's ask and the approved plan): saying "checking in" ticks off the night
// once; the streak counts consecutive nights, stays alive while tonight is
// still open, resets to 0 after a missed night with no freezes, keeps the best
// streak, and hits the tier milestones. Instants are real Sydney evenings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HabitError } from '../src/service.ts';
import { setup } from './helpers.ts';

test('a second check-in the same night records nothing', () => {
  const t = setup('2026-12-13T09:00:00Z'); // 8:00 PM Sun 13 Dec AEDT
  const first = t.service.checkIn('chat');
  assert.equal(first.alreadyCheckedIn, false);
  assert.equal(first.night, '2026-12-13');
  assert.equal(first.nightNumber, 1);

  const again = t.service.checkIn('chat');
  assert.equal(again.alreadyCheckedIn, true);
  assert.equal(again.nightNumber, 1);
  assert.equal(again.checkin.id, first.checkin.id);

  t.at('2026-12-13T14:30:00Z'); // 1:30 AM Mon 14 Dec, still Sunday's night
  const tap = t.service.checkIn('tap');
  assert.equal(tap.alreadyCheckedIn, true);
  assert.equal(tap.checkin.source, 'chat');
  assert.equal(t.rowCount(), 1);
});

test('seven nights across the April daylight-saving change reach Fury', () => {
  const t = setup('2026-04-02T10:00:00Z');
  const evenings = [
    '2026-04-02T10:00:00Z', // 9 PM Thu AEDT
    '2026-04-03T10:00:00Z', // 9 PM Fri AEDT
    '2026-04-04T10:00:00Z', // 9 PM Sat AEDT; clocks go back at 3 AM
    '2026-04-05T11:00:00Z', // 9 PM Sun AEST
    '2026-04-06T15:00:00Z', // 1 AM Tue AEST, for Monday's night
    '2026-04-07T11:00:00Z', // 9 PM Tue AEST
    '2026-04-08T11:00:00Z', // 9 PM Wed AEST
  ];
  const results = evenings.map((utc) => {
    t.at(utc);
    return t.service.checkIn('chat');
  });
  assert.deepEqual(
    results.map((r) => r.night),
    ['2026-04-02', '2026-04-03', '2026-04-04', '2026-04-05', '2026-04-06', '2026-04-07', '2026-04-08'],
  );
  assert.deepEqual(results.map((r) => r.nightNumber), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(results.map((r) => r.milestone), [true, false, true, false, false, false, true]);
  assert.deepEqual(results.map((r) => r.tier?.name), ['Spark', 'Spark', 'Ignite', 'Ignite', 'Ignite', 'Ignite', 'Fury']);
  assert.equal(results[6]!.next!.name, 'Rampage');
  assert.equal(results[6]!.next!.remaining, 7);
});

test('the October daylight-saving jump does not break the streak', () => {
  const t = setup('2026-10-01T11:00:00Z');
  for (const utc of [
    '2026-10-01T11:00:00Z', // 9 PM Thu AEST
    '2026-10-02T11:00:00Z', // 9 PM Fri AEST
    '2026-10-03T16:30:00Z', // 3:30 AM Sun AEDT, just after the jump: Saturday's night
    '2026-10-04T10:00:00Z', // 9 PM Sun AEDT
  ]) {
    t.at(utc);
    t.service.checkIn('chat');
  }
  const s = t.service.status();
  assert.equal(s.night, '2026-10-04');
  assert.deepEqual(s.streak, { current: 4, best: 4, doneTonight: true });
  assert.equal(s.tier?.name, 'Ignite');
});

test('the streak stays alive while tonight is open, then drops to 0 after a missed night', () => {
  const t = setup('2026-12-10T10:00:00Z'); // 9 PM Thu 10 Dec
  t.service.checkIn('chat');
  t.at('2026-12-11T10:00:00Z'); // 9 PM Fri 11 Dec
  t.service.checkIn('chat');

  t.at('2026-12-12T12:00:00Z'); // 11 PM Sat 12 Dec, not checked in yet
  assert.deepEqual(t.service.status().streak, { current: 2, best: 2, doneTonight: false });
  t.at('2026-12-12T16:59:00Z'); // 3:59 AM Sun 13 Dec, Saturday's night is still open
  assert.deepEqual(t.service.status().streak, { current: 2, best: 2, doneTonight: false });

  t.at('2026-12-12T17:00:00Z'); // 4:00 AM Sun 13 Dec: Saturday's night was missed
  assert.deepEqual(t.service.status().streak, { current: 0, best: 2, doneTonight: false });
  assert.equal(t.service.status().tier, null);
});

test('after a missed night the streak restarts at 1 and the best is kept', () => {
  const t = setup('2026-11-01T10:00:00Z');
  for (const day of ['01', '02', '03', '04', '05']) {
    t.at(`2026-11-${day}T10:00:00Z`); // 9 PM AEDT each night
    t.service.checkIn('chat');
  }
  t.at('2026-11-07T10:00:00Z'); // 6 Nov missed
  const r = t.service.checkIn('tap');
  assert.equal(r.nightNumber, 1);
  assert.equal(r.tier?.name, 'Spark');
  assert.deepEqual(t.service.status().streak, { current: 1, best: 5, doneTonight: true });
  assert.equal(t.service.history().total, 6);
});

test('chat-only refuses a tap and records nothing', () => {
  const t = setup('2026-12-13T09:00:00Z', ['chat']);
  assert.throws(() => t.service.checkIn('tap'), (err) => err instanceof HabitError && err.status === 403);
  assert.equal(t.rowCount(), 0);
});

test('a check-in waits as an unseen celebration until the dashboard marks it seen', () => {
  const t = setup('2026-12-13T09:00:00Z');
  const r = t.service.checkIn('chat');
  const before = t.service.today().celebrations;
  assert.equal(before.length, 1);
  assert.equal(before[0]!.id, r.checkin.id);
  assert.equal(before[0]!.nightNumber, 1);
  assert.equal(before[0]!.milestone, true);

  t.at('2026-12-13T09:05:00Z');
  assert.equal(t.service.markSeen(r.checkin.id).celebratedAt, '2026-12-13T09:05:00.000Z');
  t.at('2026-12-13T09:10:00Z');
  assert.equal(t.service.markSeen(r.checkin.id).celebratedAt, '2026-12-13T09:05:00.000Z');
  assert.deepEqual(t.service.today().celebrations, []);
  assert.throws(() => t.service.markSeen(999), (err) => err instanceof HabitError && err.status === 404);
});
