import { addDays } from '@habit/shared';

export interface Streak {
  /** Consecutive nights up to tonight, or up to last night while tonight is still open. */
  current: number;
  /** The longest run ever, including the current one. */
  best: number;
  /** True when tonight already has its check-in. */
  doneTonight: boolean;
}

/**
 * Streak rules for a once-a-night habit, from the nights that have a check-in.
 * Tonight not yet checked does not break the streak; it breaks only once a
 * whole night passes with no check-in. There are no freezes.
 */
export function computeStreak(nights: Iterable<string>, tonight: string): Streak {
  const set = new Set(nights);
  const doneTonight = set.has(tonight);
  const end = doneTonight ? tonight : addDays(tonight, -1);
  const current = runEndingOn(set, end);
  return { current, best: Math.max(current, bestRun(set)), doneTonight };
}

/** How many consecutive nights end on this night: the night number a check-in earned. */
export function runEndingOn(nights: ReadonlySet<string>, night: string): number {
  let n = 0;
  let day = night;
  while (nights.has(day)) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
}

function bestRun(nights: ReadonlySet<string>): number {
  let best = 0;
  for (const night of nights) {
    // Count only from the first night of each run, so each run is walked once.
    if (nights.has(addDays(night, -1))) continue;
    let n = 0;
    let day = night;
    while (nights.has(day)) {
      n += 1;
      day = addDays(day, 1);
    }
    best = Math.max(best, n);
  }
  return best;
}
