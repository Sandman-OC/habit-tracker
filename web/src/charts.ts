import { NIGHT_STARTS_AT_HOUR, TIME_ZONE, addDays, nightOf, weekOf } from '@habit/shared';
import type { DataHabit, DataTick } from './api.ts';

/**
 * The data page's chart rules: which ticks a filter keeps, how many each
 * habit has, how consistent it was, how the race runs, and when in the day
 * ticks happen. Pure functions of the server's rows, so tests read them
 * without a page.
 */

export type RangeChoice = 7 | 30 | 90 | 'all';
export type SourceChoice = 'any' | 'tap' | 'chat';

export interface ChartFilter {
  range: RangeChoice;
  /** Habit ids to show. */
  habits: ReadonlySet<string>;
  source: SourceChoice;
}

export interface Tick {
  habitId: string;
  night: string;
  week: string;
  targetCount: number;
  extra: boolean;
  source: 'chat' | 'tap';
  checkedAt: string;
}

export const toTicks = (rows: readonly DataTick[]): Tick[] =>
  rows.map(([habitId, night, week, targetCount, extra, source, checkedAt]) => ({
    habitId,
    night,
    week,
    targetCount,
    extra: extra === 1,
    source,
    checkedAt,
  }));

/** The first night a range covers, ending tonight; null for all time. */
export function rangeStart(range: RangeChoice, tonight: string): string | null {
  return range === 'all' ? null : addDays(tonight, -(range - 1));
}

/** Ticks of the chosen habits and source, at any night. Consistency reads these, since a week can start before the range. */
export function bySelection(ticks: readonly Tick[], filter: ChartFilter): Tick[] {
  return ticks.filter((t) => filter.habits.has(t.habitId) && (filter.source === 'any' || t.source === filter.source));
}

/** Ticks of the chosen habits and source whose night falls in the range. */
export function filterTicks(ticks: readonly Tick[], filter: ChartFilter, tonight: string): Tick[] {
  const from = rangeStart(filter.range, tonight);
  return bySelection(ticks, filter).filter((t) => (from === null || t.night >= from) && t.night <= tonight);
}

export interface HabitCount {
  habit: DataHabit;
  ticks: number;
  extras: number;
}

/** Each habit's ticks and extras among the given ticks, in the habits' order, zero counts included. */
export function countByHabit(habits: readonly DataHabit[], ticks: readonly Tick[]): HabitCount[] {
  const counts = new Map(habits.map((h) => [h.id, { habit: h, ticks: 0, extras: 0 }]));
  for (const t of ticks) {
    const c = counts.get(t.habitId);
    if (!c) continue;
    c.ticks++;
    if (t.extra) c.extras++;
  }
  return [...counts.values()];
}

/**
 * The night a habit's record starts: the night it was added, or its first
 * tick if that is earlier (a tick saved before the habit's row says it was
 * added, as in a restored or hand-seeded database).
 */
export function habitStart(habit: DataHabit, ticks: readonly Tick[]): string {
  let start = nightOf(new Date(habit.createdAt));
  for (const t of ticks) if (t.habitId === habit.id && t.night < start) start = t.night;
  return start;
}

export interface Consistency {
  /** Nights (daily) or weeks (weekly) whose target was met. */
  met: number;
  /** Nights or weeks that count: finished ones since the habit started, and tonight or this week once met. */
  periods: number;
  /** met / periods; null when no period counts yet. */
  ratio: number | null;
  /** For the race: the night each met period was won, oldest first. A week is won on the night its target was reached. */
  wins: string[];
}

/**
 * How consistent a habit was over the range: the share of its nights (daily)
 * or weeks (weekly) that met the target. Tonight, or this week, counts only
 * once met, so an evening still in progress is never a miss. A weekly habit's
 * week counts whole when any of its nights falls in the range.
 *
 * `ticks` are the habit's selected ticks at any night (bySelection); `start`
 * is its habitStart, read from all of its ticks.
 */
export function consistency(habit: DataHabit, ticks: readonly Tick[], start: string, range: RangeChoice, tonight: string): Consistency {
  const own = ticks.filter((t) => t.habitId === habit.id);
  const ranged = rangeStart(range, tonight);
  const from = ranged !== null && ranged > start ? ranged : start;
  const archived = habit.archivedAt ? nightOf(new Date(habit.archivedAt)) : null;
  const end = archived !== null && archived < tonight ? archived : tonight;
  const wins: string[] = [];
  let periods = 0;
  if (from > end) return { met: 0, periods: 0, ratio: null, wins };

  // Ticks are oldest first, so a period's last tick carries its latest target.
  const key = (t: Tick) => (habit.period === 'week' ? t.week : t.night);
  const groups = new Map<string, Tick[]>();
  for (const t of own) groups.set(key(t), [...(groups.get(key(t)) ?? []), t]);

  const step = habit.period === 'week' ? 7 : 1;
  const current = habit.period === 'week' ? weekOf(tonight) : tonight;
  for (let p = habit.period === 'week' ? weekOf(from) : from; p <= end; p = addDays(p, step)) {
    const inPeriod = groups.get(p) ?? [];
    const target = inPeriod.at(-1)?.targetCount ?? habit.targetCount;
    const met = inPeriod.length >= target;
    if (p >= current && !met) continue;
    periods++;
    if (met) wins.push(inPeriod[target - 1]!.night);
  }
  return { met: wins.length, periods, ratio: periods === 0 ? null : wins.length / periods, wins };
}

export interface Standing {
  habit: DataHabit;
  ticks: number;
  consistency: Consistency;
}

/**
 * The habits ranked most consistent first. A tie goes to the habit with more
 * ticks in the range, then to the checklist's order. A habit with no period
 * yet (ratio null) comes last.
 */
export function standings(habits: readonly DataHabit[], ticks: readonly Tick[], filter: ChartFilter, tonight: string): Standing[] {
  const selected = bySelection(ticks, filter);
  const counts = new Map(countByHabit(habits, filterTicks(ticks, filter, tonight)).map((c) => [c.habit.id, c.ticks]));
  return habits
    .filter((h) => filter.habits.has(h.id))
    .map((h) => ({
      habit: h,
      ticks: counts.get(h.id) ?? 0,
      consistency: consistency(h, selected, habitStart(h, ticks), filter.range, tonight),
    }))
    .sort(
      (a, b) =>
        (b.consistency.ratio ?? -1) - (a.consistency.ratio ?? -1) || b.ticks - a.ticks || a.habit.sortOrder - b.habit.sortOrder,
    );
}

export interface Race {
  /** The nights the race runs through, oldest first. */
  nights: string[];
  /** In standings order: each runner's share of its periods won after each night, ending at its ratio. */
  runners: { standing: Standing; progress: number[] }[];
}

/**
 * The race replays the range night by night: a runner steps forward on each
 * night it won a period, by one share of its periods, so it ends exactly at
 * its consistency. A win before the race's first night (a week begun before
 * the range) counts from the start line.
 */
export function race(ranked: readonly Standing[], ticks: readonly Tick[], range: RangeChoice, tonight: string): Race {
  const ranged = rangeStart(range, tonight);
  const starts = ranked.filter((s) => s.consistency.periods > 0).map((s) => habitStart(s.habit, ticks));
  const earliest = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : tonight;
  const first = ranged !== null && ranged > earliest ? ranged : earliest;
  const nights: string[] = [];
  for (let n = first; n <= tonight; n = addDays(n, 1)) nights.push(n);
  const runners = ranked.map((standing) => {
    const { wins, periods } = standing.consistency;
    let won = 0;
    const progress = nights.map((n) => {
      while (won < wins.length && wins[won]! <= n) won++;
      return periods === 0 ? 0 : won / periods;
    });
    return { standing, progress };
  });
  return { nights, runners };
}

const hourFormat = new Intl.DateTimeFormat('en-AU', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** The local time of day a tick was made in Sydney, in hours from midnight: 21.5 is 9:30 PM. */
export function localHour(checkedAt: string): number {
  const parts = hourFormat.formatToParts(new Date(checkedAt));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return get('hour') + get('minute') / 60;
}

/** How many ticks fell in each hour of the day, midnight first. */
export function hourCounts(ticks: readonly Tick[]): number[] {
  const counts = Array.from({ length: 24 }, () => 0);
  for (const t of ticks) counts[Math.floor(localHour(t.checkedAt))]!++;
  return counts;
}

/**
 * The habit's usual time: the middle of its tick times, counted from 4 AM
 * when the app's night starts, so 11 PM and 1 AM average to midnight, not noon.
 */
export function usualHour(ticks: readonly Tick[]): number | null {
  if (ticks.length === 0) return null;
  const sinceStart = ticks.map((t) => (localHour(t.checkedAt) - NIGHT_STARTS_AT_HOUR + 24) % 24).sort((a, b) => a - b);
  const mid = sinceStart.length / 2;
  const median = sinceStart.length % 2 ? sinceStart[Math.floor(mid)]! : (sinceStart[mid - 1]! + sinceStart[mid]!) / 2;
  return (median + NIGHT_STARTS_AT_HOUR) % 24;
}

/** 21.5 as 9:30 PM. */
export function formatHour(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60);
  const [hh, mm] = m === 60 ? [(h + 1) % 24, 0] : [h, m];
  return `${hh % 12 === 0 ? 12 : hh % 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}

/** A habit's name without its bracketed detail: Softdev practice (1 hour) is Softdev practice. */
export const shortName = (name: string) => name.replace(/\s*\(.*\)\s*$/, '');
