// Intent (captain, this task): fun ways and filters to view the data, among
// them a running race ending on a podium of the most consistent habits. These
// are the rules every view counts by: what the range, habit and source
// filters keep, how consistent a habit was, the race's standings, and the
// time of day a tick was made in Sydney.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/src/db.ts';
import { createDataReader } from '../../server/src/data.ts';
import { createHabitService } from '../../server/src/service.ts';
import {
  consistency,
  countByHabit,
  filterTicks,
  formatHour,
  habitStart,
  localHour,
  race,
  standings,
  toTicks,
  usualHour,
  type ChartFilter,
} from '../src/charts.ts';

/** 8 PM on a December 2026 night in Sydney summer time (UTC+11). */
const eightPm = (night: number) => `2026-12-${String(night).padStart(2, '0')}T09:00:00.000Z`;

/**
 * A real database run through the migrations, every habit added on 1
 * December, and ticks made through the real service at 8 PM on the nights
 * given. Returns the rows the charts read.
 */
function tracker(ticks: [habit: string, night: number, source?: 'chat' | 'tap'][], tonight: number) {
  const db = openDatabase(':memory:');
  db.prepare('UPDATE habits SET created_at = ?').run('2026-11-30T21:00:00.000Z'); // 8 AM 1 Dec in Sydney
  let now = new Date(eightPm(1));
  const service = createHabitService({ db, now: () => now });
  for (const [habit, night, source = 'tap'] of ticks) {
    now = new Date(eightPm(night));
    service.checkIn(source, habit);
  }
  const data = createDataReader(db).ticks();
  return { habits: data.habits, ticks: toTicks(data.ticks), tonight: `2026-12-${String(tonight).padStart(2, '0')}` };
}

const filterOf = (habits: string[], range: ChartFilter['range'] = 'all', source: ChartFilter['source'] = 'any'): ChartFilter => ({
  habits: new Set(habits),
  range,
  source,
});

test('the range keeps the last N nights to tonight, the source keeps chat or tap, and only chosen habits count', () => {
  const nights = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const t = tracker([...nights.map((n): ['check-in', number, 'chat'] => ['check-in', n, 'chat']), ['water', 5], ['water', 9], ['water', 10]], 10);
  const count = (f: ChartFilter) =>
    Object.fromEntries(countByHabit(t.habits.filter((h) => f.habits.has(h.id)), filterTicks(t.ticks, f, t.tonight)).map((c) => [c.habit.id, c.ticks]));

  assert.deepEqual(count(filterOf(['check-in', 'water'])), { 'check-in': 10, water: 3 });
  // 7 nights ending on the 10th start on the 4th.
  assert.deepEqual(count(filterOf(['check-in', 'water'], 7)), { 'check-in': 7, water: 3 });
  assert.deepEqual(count(filterOf(['check-in', 'water'], 'all', 'chat')), { 'check-in': 10, water: 0 });
  assert.deepEqual(count(filterOf(['water'])), { water: 3 });
});

test('a daily habit is as consistent as its met nights since it started; tonight counts only once it is met', () => {
  const before = tracker([['water', 1], ['water', 2], ['water', 4]], 5);
  const water = before.habits.find((h) => h.id === 'water')!;
  const start = habitStart(water, before.ticks);
  assert.equal(start, '2026-12-01');
  // Nights 1 to 4 count; tonight, the 5th, is still open.
  assert.deepEqual(consistency(water, before.ticks, start, 'all', before.tonight), {
    met: 3,
    periods: 4,
    ratio: 0.75,
    wins: ['2026-12-01', '2026-12-02', '2026-12-04'],
  });

  const after = tracker([['water', 1], ['water', 2], ['water', 4], ['water', 5]], 5);
  assert.equal(consistency(water, after.ticks, start, 'all', after.tonight).ratio, 0.8);

  // Tonight is the 10th: nights 1 to 9 have ended, four of them met. The last
  // 7 nights start on the 4th, and only the 9th of the 4th to 9th was met.
  const ranged = tracker([['water', 1], ['water', 2], ['water', 3], ['water', 9]], 10);
  assert.equal(consistency(water, ranged.ticks, start, 'all', ranged.tonight).ratio, 4 / 9);
  assert.deepEqual(consistency(water, ranged.ticks, start, 7, ranged.tonight), { met: 1, periods: 6, ratio: 1 / 6, wins: ['2026-12-09'] });
});

test('a weekly habit counts its weeks that met the quota, won on the night the quota was reached', () => {
  // Gym is 2 a week. The week of 30 Nov meets it on the 3rd; the week of 7 Dec
  // has one session; this week, from 14 Dec, has one so far and is still open.
  const t = tracker([['gym', 1], ['gym', 3], ['gym', 9], ['gym', 14]], 15);
  const gym = t.habits.find((h) => h.id === 'gym')!;
  assert.deepEqual(consistency(gym, t.ticks, habitStart(gym, t.ticks), 'all', t.tonight), {
    met: 1,
    periods: 2,
    ratio: 0.5,
    wins: ['2026-12-03'],
  });

  const met = tracker([['gym', 1], ['gym', 3], ['gym', 9], ['gym', 14], ['gym', 15]], 15);
  assert.deepEqual(consistency(gym, met.ticks, habitStart(gym, met.ticks), 'all', met.tonight).wins, ['2026-12-03', '2026-12-15']);
});

test('a tick saved before its habit says it was added moves the habit’s start back to that night', () => {
  const t = tracker([['walk', 1]], 3);
  const walk = { ...t.habits.find((h) => h.id === 'walk')!, createdAt: '2026-12-02T09:00:00.000Z' };
  assert.equal(habitStart(walk, t.ticks), '2026-12-01');
  const unticked = t.habits.find((h) => h.id === 'sleep')!;
  assert.equal(habitStart(unticked, t.ticks), '2026-12-01');
});

test('the race ranks the most consistent first and each runner ends at its share', () => {
  // Nights 1 to 4 have ended; tonight is the 5th.
  // check-in 4 of 4; water 2 of 4 and met tonight; walk 2 of 4; diet 1 of 4.
  const t = tracker(
    [
      ['check-in', 1],
      ['check-in', 2],
      ['check-in', 3],
      ['check-in', 4],
      ['water', 1],
      ['water', 4],
      ['water', 5],
      ['walk', 2],
      ['walk', 3],
      ['diet', 2],
    ],
    5,
  );
  const ids = ['check-in', 'water', 'walk', 'diet'];
  const ranked = standings(t.habits, t.ticks, filterOf(ids), t.tonight);
  // Water's tick tonight makes it 3 of 5 (60%), ahead of walk's 2 of 4.
  assert.deepEqual(
    ranked.map((s) => [s.habit.id, s.consistency.ratio, s.ticks]),
    [
      ['check-in', 1, 4],
      ['water', 0.6, 3],
      ['walk', 0.5, 2],
      ['diet', 0.25, 1],
    ],
  );

  const r = race(ranked, t.ticks, 'all', t.tonight);
  assert.deepEqual(r.nights, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.deepEqual(r.runners.map((x) => x.standing.habit.id), ids);
  assert.deepEqual(r.runners[0]!.progress, [0.25, 0.5, 0.75, 1, 1]);
  assert.deepEqual(r.runners[1]!.progress, [0.2, 0.2, 0.2, 0.4, 0.6]);
  assert.deepEqual(r.runners[3]!.progress, [0, 0.25, 0.25, 0.25, 0.25]);
});

test('a tie on share goes to the habit with more ticks, then to the checklist’s order, and a habit with nothing to count yet comes last', () => {
  // Tonight is the 2nd, in the week of 30 November. Walk and diet met night 1;
  // friends (1 a week) and job applications (5 a week) met this week, job
  // applications with five ticks. Every one of them is at 100%.
  const jobs = Array.from({ length: 5 }, (): ['job-applications', number] => ['job-applications', 1]);
  const t = tracker([['walk', 1], ['diet', 1], ['friends', 1], ...jobs], 2);
  const filter = filterOf(['walk', 'diet', 'sleep', 'friends', 'job-applications']);
  // Habits handed over in reverse, so the checklist's order is read, not kept.
  const rank = (habits: typeof t.habits) =>
    standings([...habits].reverse(), t.ticks, filter, t.tonight).map((s) => [s.habit.id, s.consistency.ratio, s.ticks]);
  // Unticked, sleep's night 1 counts against it as a miss.
  assert.deepEqual(rank(t.habits), [
    ['job-applications', 1, 5],
    ['diet', 1, 1],
    ['walk', 1, 1],
    ['friends', 1, 1],
    ['sleep', 0, 0],
  ]);
  // Added after tonight, sleep has no night to count yet.
  const late = t.habits.map((h) => (h.id === 'sleep' ? { ...h, createdAt: '2026-12-03T09:00:00.000Z' } : h));
  assert.deepEqual(rank(late).at(-1), ['sleep', null, 0]);
});

test('a tick’s time of day is read in Sydney, summer time or not, and a habit’s usual time spans midnight', () => {
  assert.equal(localHour('2026-12-14T10:30:00.000Z'), 21.5); // AEDT, UTC+11
  assert.equal(localHour('2026-07-14T11:30:00.000Z'), 21.5); // AEST, UTC+10
  assert.equal(formatHour(21.5), '9:30 PM');
  assert.equal(formatHour(0), '12:00 AM');
  assert.equal(formatHour(12.25), '12:15 PM');
  const at = (checkedAt: string) => ({ habitId: 'sleep', night: '', week: '', targetCount: 1, extra: false, source: 'tap' as const, checkedAt });
  // 11 PM and 1 AM: the middle is midnight, not noon.
  assert.equal(usualHour([at('2026-12-14T12:00:00.000Z'), at('2026-12-14T14:00:00.000Z')]), 0);
  assert.equal(usualHour([]), null);
});
