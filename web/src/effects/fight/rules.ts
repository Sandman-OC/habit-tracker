/**
 * The fight's numbers: how a drag becomes a punch, how hard it lands and when
 * the round ends. Pure functions, so the unit tests read the same numbers the
 * engine uses, and any later thug (a gym thug, say) gets the same rules.
 */

/** Hit points every thug starts with. */
export const THUG_HP = 1200;
/** A round ends at this many milliseconds after FIGHT! if the thug still stands. */
export const ROUND_MS = 40_000;
/** A hit within this long after the last one keeps the combo going. */
export const COMBO_WINDOW_MS = 1400;
/** Each extra combo hit adds this much damage, up to COMBO_MAX_BONUS. */
export const COMBO_STEP = 0.08;
export const COMBO_MAX_BONUS = 0.6;
/** A drag shorter than this, in pixels, is a fumble, not a punch. */
export const MIN_DRAG_PX = 18;
/** Below this power the drag counts as a fumble too. */
export const MIN_POWER = 0.12;
/** Power at or above this lands as a MAX hit: bigger number, bigger effect. */
export const MAX_POWER = 0.95;
/** Damage of a full-power body hit at Spark, before combo and head bonus. */
export const BASE_DAMAGE = 42;
export const HEAD_BONUS = 1.4;
export const LEGS_FACTOR = 0.6;
/** How much harder each tier above Spark hits: Transcend (9) hits 1.64 times as hard. */
export const TIER_STEP = 0.08;

/** The part of the thug a punch landed on, or a miss. */
export type Zone = 'head' | 'body' | 'legs' | 'miss';

export interface Punch {
  /** 0 to 1: how far back the fist was pulled. */
  power: number;
  /** Unit vector the fist flies along: opposite the drag. */
  dir: { x: number; y: number };
}

/**
 * A drag from the fist's rest point to where the finger let go. Pulling back
 * further gives more power, up to maxPull; the fist flies the opposite way.
 * Returns null for a drag too short, or pulled upwards, to count.
 */
export function punchFromDrag(dx: number, dy: number, maxPull: number): Punch | null {
  const len = Math.hypot(dx, dy);
  if (len < MIN_DRAG_PX) return null;
  const dir = { x: -dx / len, y: -dy / len };
  // A punch must travel upwards, at the thug; a drag towards the thug is a fumble.
  if (dir.y > -0.2) return null;
  const power = Math.min(1, len / maxPull);
  if (power < MIN_POWER) return null;
  return { power, dir };
}

/** How much harder a streak at this tier level hits. */
export function tierMultiplier(level: number): number {
  return 1 + TIER_STEP * (Math.min(9, Math.max(1, level)) - 1);
}

/** The bonus for a combo of this many hits in a row, the first hit being 1. */
export function comboMultiplier(combo: number): number {
  return 1 + Math.min(COMBO_MAX_BONUS, COMBO_STEP * Math.max(0, combo - 1));
}

export interface HitInput {
  power: number;
  zone: Exclude<Zone, 'miss'>;
  combo: number;
  tierLevel: number;
}

/** Damage of one landed punch: power, zone, combo and streak tier all count. */
export function damageFor(h: HitInput): number {
  const zone = h.zone === 'head' ? HEAD_BONUS : h.zone === 'legs' ? LEGS_FACTOR : 1;
  // Squaring rewards a full pull far more than a flick.
  const pull = 0.25 + 0.75 * h.power ** 2;
  return Math.max(1, Math.round(BASE_DAMAGE * pull * zone * comboMultiplier(h.combo) * tierMultiplier(h.tierLevel)));
}

/** Best KO time kept on the phone, in milliseconds; null before the first KO. */
export const BEST_KEY = 'habit.slacker.bestMs';

export function readBest(storage: Pick<Storage, 'getItem'>): number | null {
  const v = Number(storage.getItem(BEST_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Saves a KO time if it beats the best; returns true when it is a new record. */
export function recordKo(storage: Pick<Storage, 'getItem' | 'setItem'>, ms: number): boolean {
  const best = readBest(storage);
  if (best !== null && best <= ms) return false;
  storage.setItem(BEST_KEY, String(Math.round(ms)));
  return true;
}

/** 23.4 s style, as the result screen shows a KO time. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}
