import type { Checkin } from '../../api.ts';

/**
 * The water habit's numbers: what Tidal Burst prints, and Hydro Hunk's rules:
 * where a tossed bottle goes, how big the man is and how many people crowd
 * round him after so many catches, and which people and patches of sand his
 * water jet has swept. Pure functions, so the unit tests read the same
 * numbers the game uses.
 *
 * Hydro Hunk's distances are in the plan's 360 x 700 phone units, y down,
 * and its times in seconds.
 */

/** Tidal Burst's line: one glass a night is HYDRATED; a raised water target counts glasses. */
export function waterLine(c: Pick<Checkin, 'seq' | 'targetCount'>): string {
  return c.targetCount > 1 ? `GLASS ${c.seq} / ${c.targetCount}` : 'HYDRATED';
}

export interface Point {
  x: number;
  y: number;
}

/** Catches that fill him and set off the jet. */
export const CATCHES_TO_FILL = 12;
/** His drawing changes at every third catch: skinny, then fit at 3, buff at 6 and huge at 9; the twelfth fills him. */
export const STAGE_EVERY = 3;
export const STAGES = ['skinny', 'fit', 'buff', 'huge'] as const;
export type Stage = (typeof STAGES)[number];
/** The crowd starts on the third catch, one more person per catch. */
export const CROWD_FROM = 3;
export const CROWD_MAX = 10;

/** Which drawing he has after `catches` catches: 0 skinny, 1 fit, 2 buff, 3 huge. */
export const stageOf = (catches: number) => Math.min(STAGES.length - 1, Math.floor(Math.max(0, catches) / STAGE_EVERY));

/** People watching after `catches` catches: one at the third, one more per catch, up to ten. */
export const crowdOf = (catches: number) => Math.min(CROWD_MAX, Math.max(0, catches - CROWD_FROM + 1));

/** The twelfth catch sets off the jet. */
export const fills = (catches: number) => catches >= CATCHES_TO_FILL;

/** Gravity on a tossed bottle, in phone units a second squared. */
export const GRAVITY = 1400;
/** Where the bottle waits, at the bottom centre. */
export const BOTTLE_AT: Point = { x: 180, y: 640 };
/** A missed bottle lands in the sand once it falls back to this height. */
export const LAND_Y = 540;
/** Below this a flick counts as a tap and tosses nothing. */
const FLICK_SPEED = 250;
/** A flick must rise at least this fast to toss. */
const FLICK_RISE = 150;
/**
 * The slowest toss. Straight up it climbs 1200² / (2 × 1400) ≈ 514 units, past
 * his hands at their highest (y 152, so 488 above the bottle): any flick that
 * tosses at all reaches his height, and only its aim decides a catch. A
 * comfortable thumb flick on a phone measures about 1000 a second.
 */
export const MIN_TOSS_SPEED = 1200;
export const MAX_TOSS_SPEED = 1500;

export interface Velocity {
  vx: number;
  vy: number;
}

/**
 * The toss a flick of (dx, dy) phone units over `seconds` makes: its own
 * direction at its own speed, kept between MIN and MAX; or null for a tap, a
 * slow drag or one that does not rise.
 */
export function tossFromFlick(dx: number, dy: number, seconds: number): Velocity | null {
  const t = Math.max(0.016, seconds);
  const vx = dx / t;
  const vy = dy / t;
  const speed = Math.hypot(vx, vy);
  if (speed < FLICK_SPEED || vy > -FLICK_RISE) return null;
  const k = Math.min(MAX_TOSS_SPEED, Math.max(MIN_TOSS_SPEED, speed)) / speed;
  return { vx: vx * k, vy: vy * k };
}

/** Where his raised hands are, and how far either side and above or below them he can still grab a bottle. */
export interface Hands extends Point {
  reachX: number;
  reachY: number;
}

/** His hands, raised over his head, for a man whose feet stand at `feet`; higher and wider as he grows. */
export function handsOf(stage: number, feet: Point = { x: 180, y: 430 }): Hands {
  return { x: feet.x, y: feet.y - 236 - 14 * stage, reachX: 80 + 10 * stage, reachY: 40 };
}

/** The bottle's place `t` seconds after a toss with `v` from `from`. */
export function tossAt(v: Velocity, t: number, from: Point = BOTTLE_AT): Point {
  return { x: from.x + v.vx * t, y: from.y + v.vy * t + 0.5 * GRAVITY * t * t };
}

export interface TossOutcome extends Point {
  /** caught: it reached his hands; wide: it fell into the sand. */
  kind: 'caught' | 'wide';
  /** Seconds from the toss to the catch or the landing. */
  t: number;
}

/**
 * Where a toss ends: caught the first moment the bottle passes within his
 * reach, or, if it never does, wide where it falls back to the sand (kept on
 * screen so its puff shows). Stepped at 240 a second, as the bottle is drawn
 * no finer.
 */
export function tossOutcome(v: Velocity, hands: Hands, from: Point = BOTTLE_AT): TossOutcome {
  const step = 1 / 240;
  for (let t = step; t < 4; t += step) {
    const p = tossAt(v, t, from);
    if (Math.abs(p.x - hands.x) <= hands.reachX && Math.abs(p.y - hands.y) <= hands.reachY) return { kind: 'caught', t, ...p };
    const falling = v.vy + GRAVITY * t > 0;
    if (falling && p.y >= LAND_Y) return { kind: 'wide', t, x: Math.min(336, Math.max(24, p.x)), y: LAND_Y };
  }
  const p = tossAt(v, 4, from);
  return { kind: 'wide', t: 4, x: Math.min(336, Math.max(24, p.x)), y: LAND_Y };
}

/**
 * The jet's sweep: angles in radians on screen (y down), so 0 points right,
 * π/2 straight down and π left. It blasts down to his left first, holds
 * there, swings across to his right, then back to the middle.
 */
export const SWEEP_FROM = Math.PI * 0.95;
export const SWEEP_TO = Math.PI * 0.05;
/** World seconds the jet blasts at SWEEP_FROM before he swings his head. */
export const SWEEP_HOLD_S = 0.45;
/** World seconds of the swing across. */
export const SWEEP_ACROSS_S = 2.6;
/** World seconds of the swing back to the middle, after which the jet stops. */
export const SWEEP_BACK_S = 0.6;
export const JET_S = SWEEP_HOLD_S + SWEEP_ACROSS_S + SWEEP_BACK_S;
/** The jet's strongest bursts, as shares of the swing across: each gets its own impact frames. */
export const SURGES = [0.12, 0.5, 0.88] as const;

const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/** Where the jet points `t` world seconds after it bursts out. */
export function sweepAngle(t: number): number {
  if (t <= SWEEP_HOLD_S) return SWEEP_FROM;
  const across = (t - SWEEP_HOLD_S) / SWEEP_ACROSS_S;
  if (across <= 1) return SWEEP_FROM + (SWEEP_TO - SWEEP_FROM) * easeInOut(across);
  const back = Math.min(1, (t - SWEEP_HOLD_S - SWEEP_ACROSS_S) / SWEEP_BACK_S);
  return SWEEP_TO + (Math.PI / 2 - SWEEP_TO) * easeInOut(back);
}

/** The share of the swing across done at `t` world seconds, 0 to 1. */
export const acrossAt = (t: number) => Math.min(1, Math.max(0, (t - SWEEP_HOLD_S) / SWEEP_ACROSS_S));

/** The angle from his mouth to `p`. */
export const angleTo = (mouth: Point, p: Point) => Math.atan2(p.y - mouth.y, p.x - mouth.x);

/**
 * The targets, by angle, that the jet newly reaches as it turns from `from`
 * to `to`: those at an angle between the two (a target exactly where the jet
 * already pointed counts too), skipping those already in `done`. Each one
 * found is added to `done`, so the swing back across them never hits them
 * again.
 */
export function swept(from: number, to: number, targets: readonly number[], done: Set<number>): number[] {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const hit: number[] = [];
  targets.forEach((a, i) => {
    if (done.has(i) || a < lo || a > hi) return;
    done.add(i);
    hit.push(i);
  });
  // Two reached in one frame still go one after the other, nearest the jet first.
  return hit.sort((a, b) => Math.abs(targets[a]! - from) - Math.abs(targets[b]! - from));
}
