/**
 * The streak tier ladder, shared by the server (which reports tiers and
 * milestones) and the dashboard (which plays each tier's effect). One table,
 * so the two can never disagree about which night is a milestone.
 */
export interface Tier {
  /** 1 for Spark up to 9 for Transcend; the dashboard stacks effects by level. */
  level: number;
  name: string;
  /** The streak length, in nights, at which this tier begins. */
  nights: number;
}

export const TIERS: readonly Tier[] = [
  { level: 1, name: 'Spark', nights: 1 },
  { level: 2, name: 'Ignite', nights: 3 },
  { level: 3, name: 'Fury', nights: 7 },
  { level: 4, name: 'Rampage', nights: 14 },
  { level: 5, name: 'Ascend', nights: 30 },
  { level: 6, name: 'Overdrive', nights: 60 },
  { level: 7, name: 'Legend', nights: 100 },
  { level: 8, name: 'Mythic', nights: 180 },
  { level: 9, name: 'Transcend', nights: 365 },
];

/** After the last tier, one Eternal mark is earned every this many nights. */
export const ETERNAL_EVERY = 100;
export const ETERNAL_NAME = 'Eternal';

const LAST = TIERS[TIERS.length - 1]!;

export interface TierStatus extends Tier {
  /** Eternal marks earned past the last tier: 1 at 465 nights, 2 at 565, and so on. */
  eternalMarks: number;
}

/** The tier a streak of this many nights has reached, or null for a streak of 0. */
export function tierFor(streak: number): TierStatus | null {
  let reached: Tier | null = null;
  for (const tier of TIERS) {
    if (streak >= tier.nights) reached = tier;
  }
  if (!reached) return null;
  const eternalMarks = streak >= LAST.nights ? Math.floor((streak - LAST.nights) / ETERNAL_EVERY) : 0;
  return { ...reached, eternalMarks };
}

/** True when reaching exactly this streak length is a milestone night. */
export function isMilestone(streak: number): boolean {
  if (TIERS.some((tier) => tier.nights === streak)) return true;
  return streak > LAST.nights && (streak - LAST.nights) % ETERNAL_EVERY === 0;
}

/**
 * The name of the milestone reached on exactly this streak: the tier it opens,
 * or Eternal on 465, 565 and so on. Null when the night is not a milestone.
 */
export function milestoneName(streak: number): string | null {
  if (!isMilestone(streak)) return null;
  return streak > LAST.nights ? ETERNAL_NAME : tierFor(streak)!.name;
}

export interface NextMilestone {
  nights: number;
  /** The tier name it unlocks, or Eternal past the last tier. */
  name: string;
  /** Nights still to go from the current streak. */
  remaining: number;
}

/** The next milestone strictly above the current streak. */
export function nextMilestone(streak: number): NextMilestone {
  const tier = TIERS.find((t) => t.nights > streak);
  if (tier) return { nights: tier.nights, name: tier.name, remaining: tier.nights - streak };
  const past = Math.floor((streak - LAST.nights) / ETERNAL_EVERY);
  const nights = LAST.nights + (past + 1) * ETERNAL_EVERY;
  return { nights, name: ETERNAL_NAME, remaining: nights - streak };
}
