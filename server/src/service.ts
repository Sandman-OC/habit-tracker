import type { DatabaseSync } from 'node:sqlite';
import { isMilestone, nextMilestone, nightOf, tierFor, type NextMilestone, type TierStatus } from '@habit/shared';
import { computeStreak, runEndingOn, type Streak } from './streak.ts';
import { hypeLine } from './hype.ts';

export type Source = 'chat' | 'tap';
export const SOURCES: readonly Source[] = ['chat', 'tap'];

/** The habit whose nights make the streak in loop 1. */
export const STREAK_HABIT = 'check-in';

export interface HabitToday {
  id: string;
  name: string;
  effect: string;
  minigame: string | null;
  targetCount: number;
  period: 'day' | 'week';
  doneTonight: boolean;
}

export interface Checkin {
  id: number;
  habitId: string;
  night: string;
  checkedAt: string;
  source: Source;
  celebratedAt: string | null;
}

export interface Celebration {
  /** The check-in's id; POST /api/celebrations/:id/seen marks it played. */
  id: number;
  habitId: string;
  night: string;
  /** The streak length this check-in reached on its night. */
  nightNumber: number;
  tier: TierStatus | null;
  milestone: boolean;
  source: Source;
  checkedAt: string;
}

export interface CheckInResult {
  alreadyCheckedIn: boolean;
  night: string;
  nightNumber: number;
  tier: TierStatus | null;
  milestone: boolean;
  next: NextMilestone;
  hype: string;
  checkin: Checkin;
}

export class HabitError extends Error {
  readonly status: 400 | 403 | 404;
  constructor(status: 400 | 403 | 404, message: string) {
    super(message);
    this.status = status;
  }
}

export interface ServiceOptions {
  db: DatabaseSync;
  /** The clock; tests pass a fixed instant. */
  now?: () => Date;
  /** Which sources may record a check-in. */
  allowedSources?: readonly Source[];
}

interface CheckinRow {
  id: number;
  habit_id: string;
  day: string;
  checked_at: string;
  source: Source;
  celebrated_at: string | null;
}

function toCheckin(r: CheckinRow): Checkin {
  return {
    id: Number(r.id),
    habitId: r.habit_id,
    night: r.day,
    checkedAt: r.checked_at,
    source: r.source,
    celebratedAt: r.celebrated_at,
  };
}

export function createHabitService({ db, now = () => new Date(), allowedSources = SOURCES }: ServiceOptions) {
  const q = {
    habits: db.prepare(
      `SELECT id, name, effect, minigame, target_count, period FROM habits
       WHERE archived_at IS NULL ORDER BY sort_order, id`,
    ),
    habit: db.prepare('SELECT id FROM habits WHERE id = ? AND archived_at IS NULL'),
    insert: db.prepare(
      `INSERT INTO checkins (habit_id, day, checked_at, source) VALUES (?, ?, ?, ?)
       ON CONFLICT (habit_id, day) DO NOTHING`,
    ),
    one: db.prepare('SELECT * FROM checkins WHERE habit_id = ? AND day = ?'),
    byId: db.prepare('SELECT * FROM checkins WHERE id = ?'),
    nights: db.prepare('SELECT day FROM checkins WHERE habit_id = ?'),
    forNight: db.prepare('SELECT habit_id FROM checkins WHERE day = ?'),
    history: db.prepare('SELECT * FROM checkins WHERE habit_id = ? ORDER BY day'),
    unseen: db.prepare('SELECT * FROM checkins WHERE celebrated_at IS NULL ORDER BY day, id'),
    seen: db.prepare('UPDATE checkins SET celebrated_at = ? WHERE id = ? AND celebrated_at IS NULL'),
  };

  const nightsOf = (habitId: string) => new Set(q.nights.all(habitId).map((r) => String(r.day)));

  function requireHabit(habitId: string) {
    if (!q.habit.get(habitId)) throw new HabitError(404, `No habit called '${habitId}'.`);
  }

  function celebrationFor(row: CheckinRow): Celebration {
    const nightNumber = runEndingOn(nightsOf(row.habit_id), row.day);
    return {
      id: Number(row.id),
      habitId: row.habit_id,
      night: row.day,
      nightNumber,
      tier: tierFor(nightNumber),
      milestone: isMilestone(nightNumber),
      source: row.source,
      checkedAt: row.checked_at,
    };
  }

  function streak(): Streak {
    return computeStreak(nightsOf(STREAK_HABIT), nightOf(now()));
  }

  return {
    /** Records tonight's check-in once; a repeat the same night changes nothing. */
    checkIn(source: Source, habitId: string = STREAK_HABIT): CheckInResult {
      if (!SOURCES.includes(source)) throw new HabitError(400, `source must be one of: ${SOURCES.join(', ')}.`);
      if (!allowedSources.includes(source)) {
        throw new HabitError(403, `Check-ins by ${source} are turned off; allowed: ${allowedSources.join(', ')}.`);
      }
      requireHabit(habitId);
      const at = now();
      const night = nightOf(at);
      const { changes } = q.insert.run(habitId, night, at.toISOString(), source);
      const row = q.one.get(habitId, night) as unknown as CheckinRow;
      const c = celebrationFor(row);
      return {
        alreadyCheckedIn: Number(changes) === 0,
        night,
        nightNumber: c.nightNumber,
        tier: c.tier,
        milestone: c.milestone,
        next: nextMilestone(c.nightNumber),
        hype: hypeLine(night, c.nightNumber, c.tier, c.milestone),
        checkin: toCheckin(row),
      };
    },

    /** Everything the dashboard draws for tonight. */
    today() {
      const at = now();
      const night = nightOf(at);
      const done = new Set(q.forNight.all(night).map((r) => String(r.habit_id)));
      const habits: HabitToday[] = (q.habits.all() as Array<Record<string, unknown>>).map((h) => ({
        id: String(h.id),
        name: String(h.name),
        effect: String(h.effect),
        minigame: h.minigame === null ? null : String(h.minigame),
        targetCount: Number(h.target_count),
        period: h.period as HabitToday['period'],
        doneTonight: done.has(String(h.id)),
      }));
      const s = streak();
      return {
        now: at.toISOString(),
        night,
        habits,
        streak: s,
        tier: tierFor(s.current),
        next: nextMilestone(s.current),
        celebrations: (q.unseen.all() as unknown as CheckinRow[]).map(celebrationFor),
      };
    },

    /** Read-only streak summary, for the chat's streak_status tool. */
    status() {
      const s = streak();
      return { night: nightOf(now()), streak: s, tier: tierFor(s.current), next: nextMilestone(s.current) };
    },

    /** Marks a check-in's reward as played; repeating it keeps the first time. */
    markSeen(id: number): Checkin {
      q.seen.run(now().toISOString(), id);
      const row = q.byId.get(id) as unknown as CheckinRow | undefined;
      if (!row) throw new HabitError(404, `No check-in with id ${id}.`);
      return toCheckin(row);
    },

    history(habitId: string = STREAK_HABIT) {
      requireHabit(habitId);
      const checkins = (q.history.all(habitId) as unknown as CheckinRow[]).map(toCheckin);
      const s = computeStreak(
        checkins.map((r) => r.night),
        nightOf(now()),
      );
      return { habitId, checkins, total: checkins.length, streak: s };
    },
  };
}

export type HabitService = ReturnType<typeof createHabitService>;
