/**
 * The sleep habit's numbers, from the approved plan: Full Recharge's battery,
 * and Lights Out's rules. The Doomscroller throws notification bubbles at the
 * sleeper; a swipe across one sends it away. Between waves, holding winds up a
 * pillow and letting go slams it; three slams burst the Doomscroller into
 * feathers. Pure functions, so the unit tests read the numbers the game uses.
 * Distances are in the plan's 360 x 700 phone units, times in seconds.
 */

/** Full Recharge's battery: empty when it appears, full at the power-up flash. */
export function chargePercent(p: number): number {
  const q = Math.min(1, Math.max(0, p));
  // Fast at first, then the last few percent creep in, as a phone's charge does.
  return Math.round(100 * (1 - (1 - q) ** 2));
}

export const SLAMS_TO_BURST = 3;
/** Holding this long winds the pillow up all the way. */
export const WIND_UP_S = 0.9;
/** Let go before this much wind-up and the pillow only flops: a tap is not a slam. */
export const MIN_SLAM = 0.35;
/** From the burst until a new Doomscroller drifts in. */
export const RESET_S = 2.8;
/** A notification bubble's hit radius. */
export const BUBBLE_R = 36;
/** A finger moving slower than this is resting, not swiping. */
export const SWIPE_SPEED = 260;
/** Seconds a bubble takes from the Doomscroller to the sleeper's head. */
export const BUBBLE_FLIGHT_S = 3.2;
/** Seconds between two bubbles of one wave. */
export const BUBBLE_GAP_S = 0.55;

/** How far the pillow is wound up after holding for this long, 0 to 1. */
export const windUp = (heldS: number) => Math.min(1, Math.max(0, heldS / WIND_UP_S));

/** Letting go: a slam once wound up past MIN_SLAM, otherwise a flop that does nothing. */
export const releaseOf = (charge: number): 'slam' | 'flop' => (charge >= MIN_SLAM ? 'slam' : 'flop');

/** Bubbles in the wave after this many slams: each slam makes the next wave angrier. */
export const bubblesInWave = (slams: number) => 3 + 2 * Math.min(slams, SLAMS_TO_BURST - 1);

export interface Point {
  x: number;
  y: number;
}

/** Shortest distance from c to the segment a-b. */
function segmentDistance(a: Point, b: Point, c: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2));
  return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y);
}

/**
 * Whether a finger moving from a to b in this many seconds swipes away a
 * bubble at c: it must pass within the bubble's radius, and move fast enough
 * to count as a swipe rather than a resting finger.
 */
export function swipes(a: Point, b: Point, seconds: number, c: Point, r = BUBBLE_R): boolean {
  const speed = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.001, seconds);
  return speed >= SWIPE_SPEED && segmentDistance(a, b, c) <= r;
}

/** After one more slam: how many have landed, and whether that one bursts it. */
export function afterSlam(slams: number): { slams: number; burst: boolean } {
  const n = slams + 1;
  return { slams: n, burst: n >= SLAMS_TO_BURST };
}
