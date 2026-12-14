/**
 * Résumé Shuriken's rules, from the approved plan: flick up to throw; each
 * job application this week adds a gold shuriken that hits three times as
 * hard; ten hits shred the Ghoster and it rises again with the gold refilled.
 * Distances are in the plan's 360 x 700 phone units, times in seconds.
 */

export const GHOSTER_HP = 10;
export const PLAIN_DAMAGE = 1;
export const GOLD_DAMAGE = 3;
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

export const damageOf = (gold: boolean) => (gold ? GOLD_DAMAGE : PLAIN_DAMAGE);

/** Each application logged this week is one gold shuriken per Ghoster. */
export const goldFor = (applicationsThisWeek: number) => Math.max(0, applicationsThisWeek);

/** The next throw spends a gold shuriken while any are left. */
export function nextThrow(goldLeft: number): { gold: boolean; goldLeft: number } {
  return goldLeft > 0 ? { gold: true, goldLeft: goldLeft - 1 } : { gold: false, goldLeft: 0 };
}
