/**
 * What one check-in's celebration plays: which layers, for how long, and
 * whether it is a milestone or a Critical. Pure data, so tests read it and the
 * stage draws it without either guessing at the other.
 */

export type Layer =
  | 'flash'
  | 'pop'
  | 'speed-lines'
  | 'sting'
  | 'shake'
  | 'don'
  | 'impact-frame'
  | 'shockwave'
  | 'lightning'
  | 'colour-split'
  | 'cut-in'
  | 'shatter'
  | 'gold';

/**
 * What each tier adds on top of every tier below it, as the approved plan's
 * ladder lists it. Index 0 is Spark (level 1).
 */
export const LADDER: readonly (readonly Layer[])[] = [
  ['flash', 'pop'],
  ['speed-lines', 'sting'],
  ['shake', 'don'],
  ['impact-frame'],
  ['shockwave'],
  ['lightning', 'colour-split'],
  ['cut-in'],
  ['shatter'],
  ['gold'],
];

/** About two seconds for a normal night, a little more for a Critical's second hit. */
export const ORDINARY_MS = 2000;
export const CRITICAL_MS = 2400;
/** Milestone nights play once, so they may run longer; the brief caps them at six seconds. */
export const MILESTONE_MS = 5600;

/** One check-in in eight, on average, is a Critical. */
export const CRITICAL_ONE_IN = 8;

export interface CelebrationInput {
  /** The check-in's id; it fixes the Critical roll, so a replay rolls the same. */
  checkinId: number;
  nightNumber: number;
  tier: { level: number; name: string; eternalMarks: number } | null;
  milestone: boolean;
}

export interface EffectPlan {
  checkinId: number;
  nightNumber: number;
  tierLevel: number;
  tierName: string;
  eternalMarks: number;
  layers: Layer[];
  milestone: boolean;
  critical: boolean;
  durationMs: number;
}

export function layersFor(level: number): Layer[] {
  return LADDER.slice(0, Math.max(1, Math.min(level, LADDER.length))).flat();
}

/**
 * The Critical roll. A plain modulo of the id would make every eighth
 * check-in critical, which a person spots within a few weeks; mixing the bits
 * first makes it feel random while staying fixed per check-in.
 */
export function isCritical(checkinId: number): boolean {
  let h = Math.imul(checkinId ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % CRITICAL_ONE_IN === 0;
}

export function planEffect(c: CelebrationInput): EffectPlan {
  const level = c.tier?.level ?? 1;
  const critical = isCritical(c.checkinId);
  return {
    checkinId: c.checkinId,
    nightNumber: c.nightNumber,
    tierLevel: level,
    tierName: c.tier?.name ?? 'Spark',
    eternalMarks: c.tier?.eternalMarks ?? 0,
    layers: layersFor(level),
    milestone: c.milestone,
    critical,
    durationMs: c.milestone ? MILESTONE_MS : critical ? CRITICAL_MS : ORDINARY_MS,
  };
}
