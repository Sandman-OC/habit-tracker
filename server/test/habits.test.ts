// Intent (the owner's ask): "a check list" of the habits, with "gym and job
// applications ... N times a week, rather than a day". The checklist plan, piece 1,
// with the owner's answers (gym 2 and job applications 5 a week, water once
// a night): a week starts Monday 4 AM Sydney; gym counts at most once a night
// and job applications any number of times; a weekly tick past its quota is
// saved as an extra; press and hold takes back tonight's last tick; the streak
// and tiers count only the evening check-in. The nine-habits plan: food prep 2, friends
// 1 and clean spaces 1 a week, each at most once a night, extras past it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HabitError } from '../src/service.ts';
import { seedCheckIn, setup } from './helpers.ts';

// Each instant is a real Sydney evening in summer time (UTC+11).
const SAT_12_9PM = '2026-12-12T10:00:00Z';
const SUN_13_9PM = '2026-12-13T10:00:00Z';
const MON_14_359AM = '2026-12-13T16:59:00Z'; // still Sunday's night
const MON_14_4AM = '2026-12-13T17:00:00Z'; // Monday's night, a new week
const MON_14_9PM = '2026-12-14T10:00:00Z';
const TUE_15_9PM = '2026-12-15T10:00:00Z';
const WED_16_9PM = '2026-12-16T10:00:00Z';

const habitOf = (t: ReturnType<typeof setup>, id: string) => t.service.today().habits.find((h) => h.id === id)!;
const weekly = (t: ReturnType<typeof setup>) => t.db.prepare('SELECT * FROM weekly_progress ORDER BY habit_id, week').all().map((r) => ({ ...r }));

test('a new week starts at 4 AM Monday Sydney time, not at midnight', () => {
  const t = setup(SAT_12_9PM);
  t.service.checkIn('tap', 'gym');
  t.at(MON_14_359AM);
  const late = t.service.checkIn('tap', 'gym');
  assert.equal(late.night, '2026-12-13');
  assert.equal(late.checkin.week, '2026-12-07');
  assert.equal(late.checkin.weekSeq, 2);
  assert.equal(late.habit.met, true);

  t.at(MON_14_4AM);
  const fresh = t.service.checkIn('tap', 'gym');
  assert.equal(fresh.night, '2026-12-14');
  assert.equal(fresh.checkin.week, '2026-12-14');
  assert.equal(fresh.checkin.weekSeq, 1);
  assert.equal(fresh.checkin.extra, false);
  assert.equal(t.service.today().week, '2026-12-14');
  assert.deepEqual([fresh.habit.week, fresh.habit.met, fresh.habit.remaining], [1, false, 1]);
});

test('gym counts once a night toward 2 a week, then saves extras', () => {
  const t = setup(SAT_12_9PM);
  const first = t.service.checkIn('tap', 'gym');
  assert.equal(first.alreadyCheckedIn, false);
  const repeat = t.service.checkIn('chat', 'gym');
  assert.equal(repeat.alreadyCheckedIn, true);
  assert.equal(repeat.checkin.id, first.checkin.id);
  assert.equal(repeat.habit.canTick, false);
  assert.equal(t.rowCount(), 1);

  t.at(MON_14_9PM);
  t.service.checkIn('tap', 'gym');
  t.at(TUE_15_9PM);
  const second = t.service.checkIn('tap', 'gym');
  assert.deepEqual([second.habit.week, second.habit.met, second.habit.extras, second.checkin.extra], [2, true, 0, false]);
  t.at(WED_16_9PM);
  const third = t.service.checkIn('tap', 'gym');
  assert.deepEqual([third.checkin.weekSeq, third.checkin.extra, third.habit.extras, third.habit.remaining], [3, true, 1, 0]);
  assert.equal(third.habit.canTick, false);

  assert.deepEqual(weekly(t), [
    { habit_id: 'gym', week: '2026-12-07', target_count: 2, done: 1, met: 0, extras: 0 },
    { habit_id: 'gym', week: '2026-12-14', target_count: 2, done: 3, met: 1, extras: 1 },
  ]);
});

test('food prep counts once a night toward 2 a week, friends and clean spaces toward 1, and ticks past each are extras', () => {
  const t = setup(MON_14_9PM);
  const tick = (id: string) => t.service.checkIn('tap', id);
  const monday = ['food-prep', 'friends', 'clean'].map(tick);
  assert.deepEqual(monday.map((r) => [r.checkin.extra, r.habit.met]), [[false, false], [false, true], [false, true]]);
  // Once a night: a second tap tonight records nothing.
  const again = ['food-prep', 'friends', 'clean'].map(tick);
  assert.deepEqual(again.map((r) => r.alreadyCheckedIn), [true, true, true]);
  assert.equal(t.rowCount(), 3);

  t.at(TUE_15_9PM);
  const tuesday = ['food-prep', 'friends', 'clean'].map(tick);
  assert.deepEqual(tuesday.map((r) => [r.checkin.weekSeq, r.checkin.extra, r.habit.met, r.habit.extras]), [[2, false, true, 0], [2, true, true, 1], [2, true, true, 1]]);
  t.at(WED_16_9PM);
  const prep = tick('food-prep');
  assert.deepEqual([prep.checkin.weekSeq, prep.checkin.extra, prep.habit.extras, prep.habit.remaining], [3, true, 1, 0]);

  assert.deepEqual(weekly(t), [
    { habit_id: 'clean', week: '2026-12-14', target_count: 1, done: 2, met: 1, extras: 1 },
    { habit_id: 'food-prep', week: '2026-12-14', target_count: 2, done: 3, met: 1, extras: 1 },
    { habit_id: 'friends', week: '2026-12-14', target_count: 1, done: 2, met: 1, extras: 1 },
  ]);
});

test('job applications count every tick, and the sixth of the week is an extra', () => {
  const t = setup(MON_14_9PM);
  const ticks = Array.from({ length: 6 }, () => t.service.checkIn('tap', 'job-applications'));
  assert.deepEqual(ticks.map((r) => r.alreadyCheckedIn), [false, false, false, false, false, false]);
  assert.deepEqual(ticks.map((r) => r.checkin.seq), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(ticks.map((r) => r.checkin.extra), [false, false, false, false, false, true]);
  assert.deepEqual(ticks.map((r) => r.habit.met), [false, false, false, false, true, true]);
  const jobs = habitOf(t, 'job-applications');
  assert.deepEqual([jobs.tonight, jobs.week, jobs.extras, jobs.remaining, jobs.canTick, jobs.unlocked], [6, 6, 1, 0, true, true]);
  // Met and still tickable, it is an optional extra, not something left tonight.
  assert.equal(t.service.status().left.some((h) => h.id === 'job-applications'), false);

  t.at(TUE_15_9PM);
  const nextNight = t.service.checkIn('chat', 'job-applications');
  assert.deepEqual([nextNight.checkin.seq, nextNight.checkin.weekSeq, nextNight.checkin.extra], [1, 7, true]);
  assert.deepEqual(weekly(t), [{ habit_id: 'job-applications', week: '2026-12-14', target_count: 5, done: 7, met: 1, extras: 2 }]);
});

test('daily habits count once a night and open again the next night', () => {
  const t = setup(MON_14_9PM);
  for (const id of ['diet', 'water', 'walk', 'softdev', 'sleep']) {
    const first = t.service.checkIn('tap', id);
    const again = t.service.checkIn('tap', id);
    assert.equal(first.alreadyCheckedIn, false, id);
    assert.equal(again.alreadyCheckedIn, true, id);
    assert.deepEqual([again.habit.tonight, again.habit.met, again.habit.unlocked], [1, true, true], id);
  }
  assert.equal(t.rowCount(), 5);
  t.at(TUE_15_9PM);
  const water = habitOf(t, 'water');
  assert.deepEqual([water.tonight, water.week, water.met, water.unlocked, water.canTick], [0, 1, false, false, true]);
});

test('what is left tonight drops met habits and gym once ticked tonight', () => {
  const t = setup(MON_14_9PM);
  t.service.checkIn('tap', 'water');
  t.service.checkIn('tap', 'gym');
  t.service.checkIn('tap', 'job-applications');
  assert.deepEqual(t.service.status().left, [
    { id: 'check-in', name: 'Evening check-in', period: 'day', remaining: 1 },
    { id: 'diet', name: 'Eat within diet', period: 'day', remaining: 1 },
    { id: 'walk', name: '30 minutes walking', period: 'day', remaining: 1 },
    { id: 'softdev', name: 'Softdev practice (1 hour)', period: 'day', remaining: 1 },
    { id: 'sleep', name: 'Slept 7.5 hours', period: 'day', remaining: 1 },
    { id: 'food-prep', name: 'Food prep', period: 'week', remaining: 2 },
    { id: 'friends', name: 'Friends hang out', period: 'week', remaining: 1 },
    { id: 'clean', name: 'Clean spaces', period: 'week', remaining: 1 },
    { id: 'job-applications', name: 'Job applications', period: 'week', remaining: 4 },
  ]);
});

test('taking back removes only tonight’s last tick, once', () => {
  const t = setup(SUN_13_9PM);
  const lastNight = t.service.checkIn('tap', 'job-applications');
  t.at(MON_14_9PM);
  const [, b, c] = [1, 2, 3].map(() => t.service.checkIn('tap', 'job-applications').checkin);

  assert.throws(() => t.service.takeBack(b!.id), (e: HabitError) => e.status === 409);
  assert.throws(() => t.service.takeBack(lastNight.checkin.id), (e: HabitError) => e.status === 409);
  const undone = t.service.takeBack(c!.id);
  assert.equal(undone.removed.id, c!.id);
  assert.deepEqual([undone.habit.tonight, undone.habit.week, undone.habit.lastTickId], [2, 2, b!.id]);
  assert.throws(() => t.service.takeBack(c!.id), (e: HabitError) => e.status === 404);
  assert.equal(t.rowCount(), 3);

  // The next tick takes the freed number again.
  const again = t.service.checkIn('tap', 'job-applications');
  assert.deepEqual([again.checkin.seq, again.checkin.weekSeq], [3, 3]);
});

test('taking back tonight’s check-in reopens the night and the streak follows', () => {
  const t = setup(MON_14_9PM);
  seedCheckIn(t.db, '2026-12-12');
  seedCheckIn(t.db, '2026-12-13');
  const r = t.service.checkIn('tap');
  assert.equal(r.nightNumber, 3);
  t.service.takeBack(r.checkin.id);
  const today = t.service.today();
  assert.deepEqual(today.streak, { current: 2, best: 2, doneTonight: false });
  assert.equal(today.habits[0]!.unlocked, false);
});

test('chat-only mode refuses a take-back', () => {
  const t = setup(MON_14_9PM, ['chat']);
  const r = t.service.checkIn('chat', 'job-applications');
  assert.throws(() => t.service.takeBack(r.checkin.id), (e: HabitError) => e.status === 403);
  assert.equal(t.rowCount(), 1);
});

test('the streak and tiers count only the evening check-in', () => {
  const t = setup(SAT_12_9PM);
  t.service.checkIn('tap');
  t.at(SUN_13_9PM);
  t.service.checkIn('tap');
  // Monday: every other habit ticked, the check-in missed.
  t.at(MON_14_9PM);
  for (const id of ['diet', 'water', 'walk', 'softdev', 'sleep', 'food-prep', 'gym', 'friends', 'clean', 'job-applications']) {
    const r = t.service.checkIn('tap', id);
    assert.deepEqual([r.nightNumber, r.tier, r.milestone, r.next, r.hype], [null, null, false, null, null], id);
  }
  assert.deepEqual(t.service.today().streak, { current: 2, best: 2, doneTonight: false });
  t.at(TUE_15_9PM);
  assert.deepEqual(t.service.today().streak, { current: 0, best: 2, doneTonight: false });
  assert.equal(t.service.today().tier, null);
});

test('celebrations carry their habit, and only the check-in carries a night number', () => {
  const t = setup(MON_14_9PM);
  t.service.checkIn('chat');
  t.service.checkIn('chat', 'water');
  const [checkIn, water] = t.service.today().celebrations;
  assert.deepEqual([checkIn!.habitId, checkIn!.nightNumber, checkIn!.tier?.name, checkIn!.milestone], ['check-in', 1, 'Spark', true]);
  assert.deepEqual([water!.habitId, water!.nightNumber, water!.tier, water!.milestone, water!.seq], ['water', null, null, false, 1]);
});
