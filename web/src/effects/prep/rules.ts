/**
 * The numbers behind food prep's activity, Prep Rhythm. Pure functions, so
 * the unit tests read them without a page.
 *
 * Vegetables slide along the board on a beat; a tap within CLEAN_MS of one
 * crossing the knife line chops it clean. CHOPS_PER_BOX clean chops in a row
 * fill a meal box, which slams shut on the Takeout Goblin. A miss, or a tap
 * with nothing at the knife, empties the box being filled.
 */

/** 100 beats a minute. */
export const BEAT_MS = 600;
/** Which beats carry a vegetable, repeating: rests keep it a rhythm, not a metronome. */
export const PATTERN: readonly boolean[] = [true, true, true, false, true, true, false, true];
/** How far either side of a crossing a tap still chops clean, in milliseconds. */
export const CLEAN_MS = 110;
export const CHOPS_PER_BOX = 4;
export const GOBLIN_HP = 6;
/** A plain box's hit; a gold box hits GOLD_HIT times as hard. */
export const BOX_HIT = 1;
export const GOLD_HIT = 3;
/** Food prep is one a night, so a week holds at most seven. */
export const MAX_GOLD = 7;

/** One gold box for each food prep this week. */
export const goldBoxesFor = (prepThisWeek: number) => Math.min(MAX_GOLD, Math.max(0, Math.round(prepThisWeek)));

/** Whether beat `i` (from 0) carries a vegetable. */
export const vegOnBeat = (i: number) => PATTERN[((i % PATTERN.length) + PATTERN.length) % PATTERN.length]!;

/**
 * Which of the uncut vegetables a tap at `tapMs` chops: the one whose
 * crossing is nearest, if it is within CLEAN_MS. Null is a whiff.
 */
export function judgeTap(tapMs: number, crossings: readonly number[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < crossings.length; i++) {
    const off = Math.abs(crossings[i]! - tapMs);
    if (off <= CLEAN_MS && (best === null || off < Math.abs(crossings[best]! - tapMs))) best = i;
  }
  return best;
}

export interface PrepState {
  /** Clean chops in the box being filled. */
  fill: number;
  /** Gold boxes still to come this round. */
  goldLeft: number;
  hp: number;
}

export interface Slam {
  gold: boolean;
  damage: number;
  /** This slam took the goblin's last hit point. */
  ko: boolean;
}

/** A fresh goblin, and the round starting with one gold box per food prep this week. */
export const newRound = (gold: number): PrepState => ({ fill: 0, goldLeft: gold, hp: GOBLIN_HP });

/** The box being filled is gold while the round still has gold boxes. */
export const fillingGold = (s: PrepState) => s.goldLeft > 0;

/** One vegetable's outcome: chopped clean, or missed (let past or whiffed). */
export function step(s: PrepState, chop: 'clean' | 'miss'): { state: PrepState; slam: Slam | null } {
  if (chop === 'miss') return { state: { ...s, fill: 0 }, slam: null };
  if (s.fill + 1 < CHOPS_PER_BOX) return { state: { ...s, fill: s.fill + 1 }, slam: null };
  const gold = fillingGold(s);
  const damage = gold ? GOLD_HIT : BOX_HIT;
  const hp = Math.max(0, s.hp - damage);
  return {
    state: { fill: 0, goldLeft: gold ? s.goldLeft - 1 : s.goldLeft, hp },
    slam: { gold, damage, ko: hp === 0 },
  };
}
