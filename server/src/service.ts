import type { DatabaseSync } from 'node:sqlite';
import { isMilestone, nextMilestone, nightOf, tierFor, weekOf, type NextMilestone, type TierStatus } from '@habit/shared';
import { computeStreak, runEndingOn, type Streak } from './streak.ts';
import { hypeLine } from './hype.ts';

export type Source = 'chat' | 'tap';
export const SOURCES: readonly Source[] = ['chat', 'tap'];

/** The habit whose nights make the streak and tiers. */
export const STREAK_HABIT = 'check-in';

export type Period = 'day' | 'week';

export interface HabitToday {
  id: string;
  name: string;
  effect: string;
  minigame: string | null;
  /** Ticks that meet the habit: per night for a daily habit, per week for a weekly one. */
  targetCount: number;
  period: Period;
  /** Most ticks one night may record; null means no limit. */
  perNight: number | null;
  /** Ticks recorded tonight. */
  tonight: number;
  /** Ticks recorded this week, tonight's included. */
  week: number;
  /** True once the period's ticks reach the target. */
  met: boolean;
  /** Ticks past the target in the period: tonight for a daily habit, this week for a weekly one. */
  extras: number;
  /** Ticks still needed to meet the target in the period; 0 once met. */
  remaining: number;
  /** False once tonight's per-night limit is reached. */
  canTick: boolean;
  /** True once the habit has a tick tonight; its activity stays playable until 4 AM. */
  unlocked: boolean;
  /** Same as unlocked; the dashboard built before the checklist reads this name. */
  doneTonight: boolean;
  /** Tonight's last tick, the one DELETE /api/checkins/:id may take back. */
  lastTickId: number | null;
}

export interface Checkin {
  id: number;
  habitId: string;
  night: string;
  /** 1 for the night's first tick of this habit, 2 for the next. */
  seq: number;
  /** The Monday of the night's week. */
  week: string;
  weekSeq: number;
  /** The habit's target when this tick was made. */
  targetCount: number;
  period: Period;
  /** True when the tick came after the target was already met. */
  extra: boolean;
  checkedAt: string;
  source: Source;
  celebratedAt: string | null;
}

/** A tick whose reward the dashboard has not played yet. */
export interface Celebration extends Checkin {
  /** The streak length an evening check-in reached on its night; null for other habits. */
  nightNumber: number | null;
  tier: TierStatus | null;
  milestone: boolean;
}

export interface LeftItem {
  id: string;
  name: string;
  period: Period;
  /** Ticks still needed in the period. */
  remaining: number;
}

export interface TickResult {
  /** True when tonight's per-night limit was already reached, so nothing was recorded. */
  alreadyCheckedIn: boolean;
  night: string;
  week: string;
  /** The recorded tick, or tonight's last tick when nothing was recorded. */
  checkin: Checkin;
  /** The habit after this tick. */
  habit: HabitToday;
  /** Habits not yet met that can still be ticked tonight. */
  left: LeftItem[];
  /** The streak fields describe the evening check-in; for other habits they are null and false. */
  nightNumber: number | null;
  tier: TierStatus | null;
  milestone: boolean;
  next: NextMilestone | null;
  hype: string | null;
}

export interface TakeBackResult {
  removed: Checkin;
  habit: HabitToday;
}

export class HabitError extends Error {
  readonly status: 400 | 403 | 404 | 409;
  constructor(status: 400 | 403 | 404 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

export interface ServiceOptions {
  db: DatabaseSync;
  /** The clock; tests pass a fixed instant. */
  now?: () => Date;
  /** Which sources may record a tick; taking a tick back needs tap. */
  allowedSources?: readonly Source[];
}

interface HabitRow {
  id: string;
  name: string;
  effect: string;
  minigame: string | null;
  target_count: number;
  period: Period;
  per_night: number | null;
}

interface CheckinRow {
  id: number;
  habit_id: string;
  day: string;
  seq: number;
  week: string;
  week_seq: number;
  target_count: number;
  period: Period;
  extra: number;
  checked_at: string;
  source: Source;
  celebrated_at: string | null;
}

function toCheckin(r: CheckinRow): Checkin {
  return {
    id: Number(r.id),
    habitId: r.habit_id,
    night: r.day,
    seq: Number(r.seq),
    week: r.week,
    weekSeq: Number(r.week_seq),
    targetCount: Number(r.target_count),
    period: r.period,
    extra: Number(r.extra) === 1,
    checkedAt: r.checked_at,
    source: r.source,
    celebratedAt: r.celebrated_at,
  };
}

/** Lowercase words of a habit's id or name, for matching what a person typed. */
function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
}

export function createHabitService({ db, now = () => new Date(), allowedSources = SOURCES }: ServiceOptions) {
  const q = {
    habits: db.prepare(
      `SELECT id, name, effect, minigame, target_count, period, per_night FROM habits
       WHERE archived_at IS NULL ORDER BY sort_order, id`,
    ),
    habit: db.prepare(
      'SELECT id, name, effect, minigame, target_count, period, per_night FROM habits WHERE id = ? AND archived_at IS NULL',
    ),
    countNight: db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE habit_id = ? AND day = ?'),
    countWeek: db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE habit_id = ? AND week = ?'),
    lastTonight: db.prepare('SELECT * FROM checkins WHERE habit_id = ? AND day = ? ORDER BY seq DESC LIMIT 1'),
    insert: db.prepare(
      `INSERT INTO checkins (habit_id, day, seq, week, week_seq, target_count, period, extra, checked_at, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    ),
    remove: db.prepare('DELETE FROM checkins WHERE id = ?'),
    byId: db.prepare('SELECT * FROM checkins WHERE id = ?'),
    nights: db.prepare('SELECT DISTINCT day FROM checkins WHERE habit_id = ?'),
    history: db.prepare('SELECT * FROM checkins WHERE habit_id = ? ORDER BY day, seq'),
    unseen: db.prepare('SELECT * FROM checkins WHERE celebrated_at IS NULL ORDER BY day, id'),
    seen: db.prepare('UPDATE checkins SET celebrated_at = ? WHERE id = ? AND celebrated_at IS NULL'),
  };

  const count = (stmt: typeof q.countNight, habitId: string, key: string) => Number(stmt.get(habitId, key)!.n);
  const nightsOf = (habitId: string) => new Set(q.nights.all(habitId).map((r) => String(r.day)));

  function requireHabit(habitId: string): HabitRow {
    const row = q.habit.get(habitId) as unknown as HabitRow | undefined;
    if (!row) throw new HabitError(404, `No habit called '${habitId}'.`);
    return row;
  }

  function progress(h: HabitRow, night: string): HabitToday {
    const target = Number(h.target_count);
    const perNight = h.per_night === null ? null : Number(h.per_night);
    const tonight = count(q.countNight, h.id, night);
    const week = count(q.countWeek, h.id, weekOf(night));
    const inPeriod = h.period === 'week' ? week : tonight;
    const last = q.lastTonight.get(h.id, night) as unknown as CheckinRow | undefined;
    return {
      id: h.id,
      name: h.name,
      effect: h.effect,
      minigame: h.minigame,
      targetCount: target,
      period: h.period,
      perNight,
      tonight,
      week,
      met: inPeriod >= target,
      extras: Math.max(0, inPeriod - target),
      remaining: Math.max(0, target - inPeriod),
      canTick: perNight === null || tonight < perNight,
      unlocked: tonight > 0,
      doneTonight: tonight > 0,
      lastTickId: last ? Number(last.id) : null,
    };
  }

  function allProgress(night: string): HabitToday[] {
    return (q.habits.all() as unknown as HabitRow[]).map((h) => progress(h, night));
  }

  function leftFrom(habits: HabitToday[]): LeftItem[] {
    return habits
      .filter((h) => !h.met && h.canTick)
      .map((h) => ({ id: h.id, name: h.name, period: h.period, remaining: h.remaining }));
  }

  function celebrationFor(row: CheckinRow): Celebration {
    const base = toCheckin(row);
    if (row.habit_id !== STREAK_HABIT) return { ...base, nightNumber: null, tier: null, milestone: false };
    const nightNumber = runEndingOn(nightsOf(STREAK_HABIT), row.day);
    return { ...base, nightNumber, tier: tierFor(nightNumber), milestone: isMilestone(nightNumber) };
  }

  function streak(): Streak {
    return computeStreak(nightsOf(STREAK_HABIT), nightOf(now()));
  }

  /** Runs fn in one write transaction, so a tick's counts and its insert cannot interleave with another write. */
  function inTransaction<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function checkSource(source: Source) {
    if (!SOURCES.includes(source)) throw new HabitError(400, `source must be one of: ${SOURCES.join(', ')}.`);
    if (!allowedSources.includes(source)) {
      throw new HabitError(403, `Check-ins by ${source} are turned off; allowed: ${allowedSources.join(', ')}.`);
    }
  }

  return {
    /**
     * Records one tick of a habit tonight. Once tonight's per-night limit is
     * reached, another tick records nothing and returns tonight's last tick, so
     * a repeat evening check-in stays a no-op.
     */
    checkIn(source: Source, habitId: string = STREAK_HABIT): TickResult {
      checkSource(source);
      const habit = requireHabit(habitId);
      const at = now();
      const night = nightOf(at);
      const week = weekOf(night);
      const { row, recorded } = inTransaction(() => {
        const tonight = count(q.countNight, habitId, night);
        if (habit.per_night !== null && tonight >= Number(habit.per_night)) {
          return { row: q.lastTonight.get(habitId, night) as unknown as CheckinRow, recorded: false };
        }
        const seq = tonight + 1;
        const weekSeq = count(q.countWeek, habitId, week) + 1;
        const target = Number(habit.target_count);
        const extra = (habit.period === 'week' ? weekSeq : seq) > target ? 1 : 0;
        const inserted = q.insert.get(
          habitId, night, seq, week, weekSeq, target, habit.period, extra, at.toISOString(), source,
        ) as unknown as CheckinRow;
        return { row: inserted, recorded: true };
      });
      const habits = allProgress(night);
      const c = celebrationFor(row);
      return {
        alreadyCheckedIn: !recorded,
        night,
        week,
        checkin: toCheckin(row),
        habit: habits.find((h) => h.id === habitId)!,
        left: leftFrom(habits),
        nightNumber: c.nightNumber,
        tier: c.tier,
        milestone: c.milestone,
        next: c.nightNumber === null ? null : nextMilestone(c.nightNumber),
        hype: c.nightNumber === null ? null : hypeLine(night, c.nightNumber, c.tier),
      };
    },

    /**
     * Removes a tick, only when it is tonight's last tick of its habit. Naming
     * the tick, not the habit, means a retried request cannot take back a
     * second one.
     */
    takeBack(id: number): TakeBackResult {
      if (!allowedSources.includes('tap')) {
        throw new HabitError(403, `Taking a tick back needs tap check-ins, which are turned off.`);
      }
      const night = nightOf(now());
      const removed = inTransaction(() => {
        const row = q.byId.get(id) as unknown as CheckinRow | undefined;
        if (!row) throw new HabitError(404, `No check-in with id ${id}.`);
        const last = q.lastTonight.get(row.habit_id, night) as unknown as CheckinRow | undefined;
        if (!last || Number(last.id) !== Number(row.id)) {
          throw new HabitError(409, `Only tonight's last tick of a habit can be taken back.`);
        }
        q.remove.run(id);
        return row;
      });
      return { removed: toCheckin(removed), habit: progress(requireHabit(removed.habit_id), night) };
    },

    /** Everything the dashboard draws for tonight. */
    today() {
      const at = now();
      const night = nightOf(at);
      const habits = allProgress(night);
      const s = streak();
      return {
        now: at.toISOString(),
        night,
        week: weekOf(night),
        habits,
        left: leftFrom(habits),
        streak: s,
        tier: tierFor(s.current),
        next: nextMilestone(s.current),
        celebrations: (q.unseen.all() as unknown as CheckinRow[]).map(celebrationFor),
      };
    },

    /** Read-only streak summary and what is left tonight, for the chat's streak_status tool. */
    status() {
      const night = nightOf(now());
      const s = streak();
      return {
        night,
        streak: s,
        tier: tierFor(s.current),
        next: nextMilestone(s.current),
        left: leftFrom(allProgress(night)),
      };
    },

    /**
     * Finds a habit from what a person called it, such as "gym", "water" or
     * "job applications". Each word of three letters or more matches a word of
     * the habit's id or name that starts with it, or that it starts with; the
     * habit with the most matching words wins, and a tie is refused.
     */
    findHabit(name: string): { id: string; name: string } {
      const habits = q.habits.all() as unknown as HabitRow[];
      const wanted = name.trim().toLowerCase();
      const exact = habits.find((h) => h.id === wanted || h.name.toLowerCase() === wanted);
      if (exact) return { id: exact.id, name: exact.name };
      const asked = words(wanted);
      const scored = habits
        .map((h) => {
          const own = words(`${h.id} ${h.name}`);
          const score = asked.filter((a) => own.some((w) => w.startsWith(a) || a.startsWith(w))).length;
          return { h, score };
        })
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score);
      const names = habits.map((h) => h.name).join(', ');
      if (scored.length === 0) throw new HabitError(404, `No habit matches '${name}'. Habits: ${names}.`);
      if (scored.length > 1 && scored[0]!.score === scored[1]!.score) {
        throw new HabitError(400, `'${name}' could be ${scored[0]!.h.name} or ${scored[1]!.h.name}. Habits: ${names}.`);
      }
      return { id: scored[0]!.h.id, name: scored[0]!.h.name };
    },

    habitNames(): string[] {
      return (q.habits.all() as unknown as HabitRow[]).map((h) => h.name);
    },

    /** Marks a tick's reward as played; repeating it keeps the first time. */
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
