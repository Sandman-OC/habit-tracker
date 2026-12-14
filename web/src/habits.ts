import type { Checkin, HabitToday } from './api.ts';

/**
 * How each habit looks on the checklist, and what a tap on its row does.
 * Pure functions of the server's numbers, so tests read them without a page.
 */

export type IconName = 'seal' | 'plate' | 'drop' | 'steps' | 'wok' | 'moon' | 'knife' | 'bar' | 'pair' | 'sparkle' | 'star' | 'dot';

export interface HabitLook {
  colour: number;
  icon: IconName;
}

/** By habit id; a habit added on the server later falls back to FALLBACK_LOOK. */
export const LOOKS: Record<string, HabitLook> = {
  'check-in': { colour: 0xff3b3b, icon: 'seal' },
  diet: { colour: 0xa3e635, icon: 'plate' },
  water: { colour: 0x3fa9ff, icon: 'drop' },
  walk: { colour: 0x2ec4b6, icon: 'steps' },
  softdev: { colour: 0xe84cff, icon: 'wok' },
  sleep: { colour: 0x7c83ff, icon: 'moon' },
  'food-prep': { colour: 0xf4d35e, icon: 'knife' },
  gym: { colour: 0xff5a1f, icon: 'bar' },
  friends: { colour: 0xff8fa3, icon: 'pair' },
  clean: { colour: 0x8ff0ff, icon: 'sparkle' },
  'job-applications': { colour: 0x39ffb0, icon: 'star' },
};

export const FALLBACK_LOOK: HabitLook = { colour: 0xb9aecb, icon: 'dot' };

export const lookOf = (habitId: string): HabitLook => LOOKS[habitId] ?? FALLBACK_LOOK;

/** What a tap on the row's switch does. */
export type TapAction = 'tick' | 'take-back';

export interface RowState {
  /** The switch shows on. */
  checked: boolean;
  /** What toggling the switch does. */
  tap: TapAction;
  /**
   * A separate minus takes back tonight's last tick. It shows only where the
   * switch itself would add another tick instead: no per-night limit, or a
   * daily count still short of its target.
   */
  minus: boolean;
  /** A weekly quota already met that can still take a tick tonight: dashed border. */
  optionalExtra: boolean;
  badge: 'OPTIONAL EXTRA' | 'QUOTA MET' | null;
  /** Weekly pips: one per tick needed, then one per extra. */
  pips: Array<'on' | 'off' | 'extra'> | null;
}

/** How many ticks one night may hold before the switch shows on. Null: no limit, the switch always adds. */
export function nightCap(h: HabitToday): number | null {
  if (h.period === 'day') return Math.min(h.targetCount, h.perNight ?? h.targetCount);
  return h.perNight;
}

export function rowState(h: HabitToday): RowState {
  const cap = nightCap(h);
  const full = cap !== null && h.tonight >= cap;
  const checked = cap === null ? h.tonight > 0 : full;
  const weekly = h.period === 'week';
  const optionalExtra = weekly && h.met && h.canTick;
  return {
    checked,
    tap: full ? 'take-back' : 'tick',
    minus: h.tonight > 0 && !full,
    optionalExtra,
    badge: !weekly || !h.met ? null : optionalExtra ? 'OPTIONAL EXTRA' : 'QUOTA MET',
    pips: weekly
      ? Array.from({ length: Math.max(h.targetCount, h.week) }, (_, i) => (i < Math.min(h.week, h.targetCount) ? 'on' : i < h.week ? 'extra' : 'off'))
      : null,
  };
}

/** The row's second line. Each name is null until that habit's effect or activity is built. */
export function rowHint(h: HabitToday, effectName: string | null, activityName: string | null): string {
  if (h.period === 'week') {
    // A met quota shows in the row's badge, so the hint leaves it out and stays one line.
    const parts = [`${h.week} / ${h.targetCount} this week`];
    if (h.extras > 0) parts.push(`+${h.extras} extra`);
    if (h.perNight === null && h.tonight > 0) parts.push(`${h.tonight} tonight`);
    return parts.join(' · ');
  }
  const cap = nightCap(h)!;
  if (h.id === 'check-in') return h.tonight > 0 ? 'Checked in tonight' : 'Say “checking in”, or tap';
  if (cap > 1 && h.tonight < cap) return `${h.tonight} / ${cap} tonight`;
  if (h.tonight >= cap) return activityName ? `${activityName} unlocked` : 'Done tonight';
  return effectName ? `Daily · tick for ${effectName}` : 'Daily';
}

/** The line a tick's effect prints, from the tick's own saved counts. */
export function tickLine(c: Checkin): string {
  if (c.period === 'week') {
    const count = `${c.weekSeq} / ${c.targetCount} THIS WEEK`;
    if (c.extra) return `OPTIONAL EXTRA · ${count}`;
    return c.weekSeq === c.targetCount ? `QUOTA MET · ${count}` : count;
  }
  return c.targetCount > 1 ? `${c.seq} / ${c.targetCount} TONIGHT` : 'DONE TONIGHT';
}

/** The daily habits, all met: FULL CLEAR plays when a tick makes this true. */
export function allDailyMet(habits: readonly HabitToday[]): boolean {
  const daily = habits.filter((h) => h.period === 'day');
  return daily.length > 0 && daily.every((h) => h.met);
}
