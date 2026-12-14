/**
 * The numbers behind the gym's effect and its activity, Iron Slam. Pure
 * functions, so the unit tests read them without a page.
 */

export interface GymTick {
  weekSeq: number;
  targetCount: number;
  extra: boolean;
}

/** The gold line Iron Drop slams under the barbell, if the tick earned one. */
export function dropBanner(c: GymTick): 'QUOTA MET' | 'BONUS ROUND' | null {
  if (c.extra) return 'BONUS ROUND';
  return c.weekSeq === c.targetCount ? 'QUOTA MET' : null;
}

/** More plates than this would not fit on the bar at a phone's width. */
export const MAX_PLATES = 6;

/** One plate a side for each gym session this week. */
export const platesFor = (gymThisWeek: number) => Math.min(MAX_PLATES, Math.max(1, Math.round(gymThisWeek)));

/** Taps from the floor to overhead if the bar never sank: each plate adds one. */
export const tapsToLift = (plates: number) => 6 + plates;

/** How much of the lift the bar loses each second between taps: heavier bars sink faster. */
export const sinkPerSecond = (plates: number) => 0.1 + 0.015 * plates;

/**
 * The bar's height after `dt` seconds with `taps` taps in them, from 0 on the
 * floor to 1 overhead. It never sinks below the floor.
 */
export function stepLift(lift: number, dt: number, taps: number, plates: number): number {
  return Math.min(1, Math.max(0, lift + taps / tapsToLift(plates) - sinkPerSecond(plates) * dt));
}

/** How flat the slam squashes the Excuse: heavier bars crush harder. */
export const crushForce = (plates: number) => 1.15 + 0.03 * plates;
