/**
 * Résumé Shuriken's rules, from the approved plan: one shuriken rests at the
 * bottom centre; circling a finger round it spins it up through five colour
 * tiers; flick up to throw, and its spin bends the flight. Twelve health
 * shreds the Ghoster and it rises again. Distances are in the plan's
 * 360 x 700 phone units, times in seconds, spin in turns a second with
 * clockwise (as seen on screen) positive.
 */

export const GHOSTER_HP = 12;
/** From the shred to the Ghoster rising again. */
export const RESPAWN_S = 2.6;

/** A tap, a slow drag or a downward one still throws: straight up at this speed. */
export const STRAIGHT_UP_SPEED = 1500;
export const MIN_THROW_SPEED = 900;
export const MAX_THROW_SPEED = 2300;
/** Below this a flick counts as a tap. */
const FLICK_SPEED = 250;
/** A flick must rise at least this fast to keep its own aim. */
const FLICK_RISE = 100;

/** Each full circle a finger draws round the shuriken adds this much spin. */
export const SPIN_PER_CIRCLE = 1.5;
export const MAX_SPIN = 8;
/** With no finger on it, spin falls by this many turns a second, each second. */
export const SPIN_DRAIN = 1;
/** Sideways pull on a thrown shuriken, in units a second squared, per turn a second of spin. */
export const CURVE_PER_TURN = 600;
export const GRAVITY = 260;

export interface Velocity {
  vx: number;
  vy: number;
}

/**
 * The throw a flick makes: its own direction at its own speed, kept between
 * MIN and MAX; or, for a tap, a slow drag or one that does not rise, straight up.
 */
export function throwFromFlick(dx: number, dy: number, seconds: number): Velocity {
  const t = Math.max(0.016, seconds);
  const vx = dx / t;
  const vy = dy / t;
  const speed = Math.hypot(vx, vy);
  if (speed < FLICK_SPEED || vy > -FLICK_RISE) return { vx: 0, vy: -STRAIGHT_UP_SPEED };
  const k = Math.min(MAX_THROW_SPEED, Math.max(MIN_THROW_SPEED, speed)) / speed;
  return { vx: vx * k, vy: vy * k };
}

/** Whether a release that does not count as a tap is a throw: fast enough and rising. */
export function isFlickUp(dx: number, dy: number, seconds: number): boolean {
  const t = Math.max(0.016, seconds);
  return Math.hypot(dx, dy) / t >= FLICK_SPEED && dy / t <= -FLICK_RISE * 4;
}

/**
 * Spin after a finger sweeps `radians` round the shuriken's centre: a full
 * circle (2π) adds SPIN_PER_CIRCLE in the sweep's direction, up to MAX_SPIN
 * either way. Circling against the spin slows it, then turns it round.
 */
export function circleSpin(spin: number, radians: number): number {
  const next = spin + (radians / (Math.PI * 2)) * SPIN_PER_CIRCLE;
  return Math.max(-MAX_SPIN, Math.min(MAX_SPIN, next));
}

/** Spin after `seconds` with no finger on it: it falls toward 0 by SPIN_DRAIN a second and stops there. */
export function drainSpin(spin: number, seconds: number): number {
  const left = Math.abs(spin) - SPIN_DRAIN * seconds;
  return left <= 0 ? 0 : Math.sign(spin) * left;
}

export type TierName = 'none' | 'spin' | 'fast' | 'blazing' | 'max';

export interface Tier {
  /** 0 to 4, white to MAX. */
  level: number;
  name: TierName;
  /** The word that pops on a tier-up; empty for white. */
  word: string;
  colour: number;
  damage: number;
  /** The impact kit's hit for a strike at this tier; heavy-crack adds a screen crack. */
  hit: 'light' | 'heavy' | 'heavy-crack' | 'finisher';
}

export const TIERS: readonly Tier[] = [
  { level: 0, name: 'none', word: '', colour: 0xffffff, damage: 1, hit: 'light' },
  { level: 1, name: 'spin', word: 'SPIN', colour: 0x3dff6e, damage: 2, hit: 'heavy' },
  { level: 2, name: 'fast', word: 'FAST', colour: 0x3d9bff, damage: 3, hit: 'heavy' },
  { level: 3, name: 'blazing', word: 'BLAZING', colour: 0xb24dff, damage: 4, hit: 'heavy-crack' },
  { level: 4, name: 'max', word: 'MAX', colour: 0xff1f3d, damage: 6, hit: 'finisher' },
];

/** The spin each tier starts at, in turns a second, either way round. */
export const TIER_FROM = [0, 1.5, 3, 5, MAX_SPIN] as const;

export function tierOf(spin: number): Tier {
  const s = Math.abs(spin);
  for (let i = TIERS.length - 1; i > 0; i--) if (s >= TIER_FROM[i]!) return TIERS[i]!;
  return TIERS[0]!;
}

/** Sideways pull from spin: clockwise pulls right (+x), anticlockwise left, harder the faster it turns. */
export const curvePull = (spin: number) => spin * CURVE_PER_TURN;

export interface Flight {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The spin it was thrown with; it keeps it all the way. */
  spin: number;
}

/** A thrown shuriken `dt` seconds on: gravity pulls it down and its spin pulls it sideways. */
export function fly(f: Flight, dt: number): Flight {
  const ax = curvePull(f.spin);
  const vx = f.vx + ax * dt;
  const vy = f.vy + GRAVITY * dt;
  return { x: f.x + vx * dt, y: f.y + vy * dt, vx, vy, spin: f.spin };
}

/**
 * The one shuriken in hand: ready while it rests at the bottom, gone while
 * it flies. Only one is ever in the air; the next appears when it lands.
 */
export interface Hand {
  ready: boolean;
  spin: number;
}

/** Throws the shuriken in hand with its spin, or null while one is still in the air. */
export function takeThrow(hand: Hand): { hand: Hand; spin: number } | null {
  if (!hand.ready) return null;
  return { hand: { ready: false, spin: 0 }, spin: hand.spin };
}

/** The thrown one has hit or gone off screen: a fresh one rests in hand, not spinning. */
export const landed = (): Hand => ({ ready: true, spin: 0 });
