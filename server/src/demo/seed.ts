import { addDays, nightOf, TIME_ZONE, weekOf } from '@habit/shared';
import type { SqlDatabase, Transaction } from '../sql.ts';
import { STREAK_HABIT } from '../service.ts';

/** How many nights of made-up history the demo starts with, ending last night. */
export const DEMO_NIGHTS = 42;

/**
 * The evening check-in's run ending last night. Ascend begins at 30 nights,
 * so a visitor's first tap tonight earns the milestone.
 */
export const DEMO_STREAK = 29;

/** Nights before the current run with no check-in, counted back from last night. */
const MISSED_CHECK_INS = [DEMO_STREAK + 1, DEMO_STREAK + 7];

/** The chance a daily habit is ticked on a night, so the history looks lived in rather than perfect. */
const DAILY_RATE: Record<string, number> = {
  diet: 0.7,
  water: 0.85,
  walk: 0.65,
  softdev: 0.8,
  sleep: 0.6,
};
const DEFAULT_DAILY_RATE = 0.7;

/** Ticks a whole week of each weekly habit gets: one of these, picked at random. */
const WEEKLY_TICKS: Record<string, readonly number[]> = {
  'food-prep': [1, 2, 2, 3],
  gym: [1, 2, 2, 2, 3],
  friends: [0, 1, 1, 2],
  clean: [0, 1, 1, 1],
  'job-applications': [2, 4, 5, 5, 6, 8],
};
const DEFAULT_WEEKLY_TICKS = [0, 1, 2];

/** The same made-up history for every visitor, shifted to end on their last night. */
const SEED = 20_261_217;

/** mulberry32: a small, fixed-seed random number source, so every sandbox gets the same history. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const localParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The UTC instant of a Sydney wall-clock time on a night's evening; evenings never fall in a daylight-saving jump. */
export function eveningAt(night: string, hour: number, minute: number): Date {
  const [y, m, d] = night.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  const parts = Object.fromEntries(localParts.formatToParts(new Date(wall)).map((p) => [p.type, Number(p.value)]));
  const shown = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
  return new Date(wall - (shown - wall));
}

interface HabitRow {
  id: string;
  target: number;
  period: 'day' | 'week';
  perNight: number | null;
}

interface Tick {
  habitId: string;
  night: string;
  at: Date;
  source: 'chat' | 'tap';
}

/**
 * Fills a freshly migrated database with six weeks of made-up ticks ending
 * last night, for the public demo: the evening check-in on a run of
 * DEMO_STREAK nights after two misses, and the other habits ticked often but
 * not always. Every tick is already celebrated, so no sealed reward waits. It
 * also dates each habit back to the first night, so the charts draw all six
 * weeks.
 */
export function seedDemo(db: SqlDatabase, transaction: Transaction, now: Date): { ticks: number } {
  const rand = random(SEED);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const lastNight = addDays(nightOf(now), -1);
  const first = addDays(lastNight, -(DEMO_NIGHTS - 1));
  const nights = Array.from({ length: DEMO_NIGHTS }, (_, i) => addDays(first, i));

  const habits = db
    .prepare('SELECT id, target_count, period, per_night FROM habits WHERE archived_at IS NULL ORDER BY sort_order, id')
    .all()
    .map((r): HabitRow => ({
      id: String(r.id),
      target: Number(r.target_count),
      period: r.period as HabitRow['period'],
      perNight: r.per_night === null ? null : Number(r.per_night),
    }));

  const tick = (habitId: string, night: string): Tick => ({
    habitId,
    night,
    // Between 6:00 and 11:59 PM, mostly tapped on the phone.
    at: eveningAt(night, 18 + Math.floor(rand() * 6), Math.floor(rand() * 60)),
    source: rand() < 0.25 ? 'chat' : 'tap',
  });

  const ticks: Tick[] = [];
  const missed = new Set(MISSED_CHECK_INS.map((back) => addDays(lastNight, -(back - 1))));
  for (const h of habits) {
    if (h.period === 'day') {
      for (const night of nights) {
        const on = h.id === STREAK_HABIT ? !missed.has(night) : rand() < (DAILY_RATE[h.id] ?? DEFAULT_DAILY_RATE);
        if (on) ticks.push(tick(h.id, night));
      }
      continue;
    }
    const weeks = new Map<string, string[]>();
    for (const night of nights) weeks.set(weekOf(night), [...(weeks.get(weekOf(night)) ?? []), night]);
    for (const weekNights of weeks.values()) {
      // A week the history only partly covers gets its share of the ticks.
      const whole = pick(WEEKLY_TICKS[h.id] ?? DEFAULT_WEEKLY_TICKS);
      let count = Math.round((whole * weekNights.length) / 7);
      const free = [...weekNights];
      while (count > 0 && free.length > 0) {
        const night = free[Math.floor(rand() * free.length)]!;
        ticks.push(tick(h.id, night));
        count -= 1;
        // A habit with a nightly limit of one never gets two ticks on a night.
        if (h.perNight !== null) free.splice(free.indexOf(night), 1);
      }
    }
  }
  ticks.sort((a, b) => a.at.getTime() - b.at.getTime());

  const insert = db.prepare(
    `INSERT INTO checkins (habit_id, day, seq, week, week_seq, target_count, period, extra, checked_at, source, celebrated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byId = new Map(habits.map((h) => [h.id, h]));
  const counts = new Map<string, number>();
  const bump = (key: string) => {
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n;
  };
  transaction(() => {
    for (const t of ticks) {
      const h = byId.get(t.habitId)!;
      const week = weekOf(t.night);
      const seq = bump(`${t.habitId} night ${t.night}`);
      const weekSeq = bump(`${t.habitId} week ${week}`);
      const extra = (h.period === 'week' ? weekSeq : seq) > h.target ? 1 : 0;
      const checkedAt = t.at.toISOString();
      const celebratedAt = new Date(t.at.getTime() + 20_000).toISOString();
      insert.run(t.habitId, t.night, seq, week, weekSeq, h.target, h.period, extra, checkedAt, t.source, celebratedAt);
    }
    db.prepare('UPDATE habits SET created_at = ? WHERE archived_at IS NULL').run(eveningAt(first, 12, 0).toISOString());
  });
  return { ticks: ticks.length };
}
