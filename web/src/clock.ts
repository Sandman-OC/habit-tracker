import { TIME_ZONE } from '@habit/shared';

export type FlameState = 'out' | 'calm' | 'flicker' | 'danger' | 'lit';

/** Evening starts at 6 PM; danger at 9 PM, lasting until the night ends at 4 AM. */
export const FLICKER_FROM_HOUR = 18;
export const DANGER_FROM_HOUR = 21;
export const NIGHT_ENDS_HOUR = 4;

export function sydneyHour(instant: Date): number {
  const h = new Intl.DateTimeFormat('en-AU', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(instant)
    .find((p) => p.type === 'hour')!.value;
  return Number(h);
}

/**
 * How the streak flame looks right now. A streak of 0 has nothing to lose, so
 * it never shows danger; it waits for its first spark.
 */
export function flameState(instant: Date, streak: number, doneTonight: boolean): FlameState {
  if (doneTonight) return 'lit';
  if (streak === 0) return 'out';
  const h = sydneyHour(instant);
  if (h >= DANGER_FROM_HOUR || h < NIGHT_ENDS_HOUR) return 'danger';
  if (h >= FLICKER_FROM_HOUR) return 'flicker';
  return 'calm';
}
