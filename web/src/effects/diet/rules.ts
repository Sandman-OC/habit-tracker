/**
 * Craving Cutter's rules, from the approved plan: the Craving hurls junk food
 * down at your plate; a swipe through a piece cuts it into two halves; ten
 * cuts and the Craving deflates, pops into confetti and puffs back up.
 * Distances are in the plan's 360 x 700 phone units, times in seconds.
 */

export const CUTS_TO_POP = 10;
/** From the tenth cut to the pop: the Craving sags and wobbles flat. */
export const DEFLATE_S = 0.7;
/** From the pop to the Craving puffing back up with its cuts reset. */
export const RESPAWN_S = 2.4;
/** How long the puff back up takes; it throws nothing until it is whole. */
export const PUFF_S = 0.5;

/**
 * A finger moving slower than this is resting or dragging, not swiping:
 * it cuts nothing, so a thumb parked on the plate does not slice what lands.
 */
export const SLASH_SPEED = 450;
/** A piece counts as touched within this many units of its centre. */
export const JUNK_RADIUS = 26;
/** How fast the two halves part, sideways from the cut, in units a second. */
export const PART_SPEED = 140;

export const JUNK_KINDS = ['burger', 'fries', 'doughnut'] as const;
export type JunkKind = (typeof JUNK_KINDS)[number];

/** Burgers, fries and doughnuts in turn, so each kind shows up within three throws. */
export const junkAt = (n: number): JunkKind => JUNK_KINDS[((n % JUNK_KINDS.length) + JUNK_KINDS.length) % JUNK_KINDS.length]!;

/** Seconds between volleys: brisk while the Craving is fresh, a little faster as it takes cuts. */
export const throwGap = (cuts: number) => 1.2 - 0.04 * Math.min(cuts, CUTS_TO_POP);

/** It hurls two at a time, one from each hand, and three once it is hurting. */
export const volleySize = (cuts: number) => (cuts >= 4 ? 3 : 2);

export interface Point {
  x: number;
  y: number;
}

/** True when a swipe step moved fast enough to cut. */
export const isSlash = (from: Point, to: Point, seconds: number) => Math.hypot(to.x - from.x, to.y - from.y) / Math.max(seconds, 1e-3) >= SLASH_SPEED;

/**
 * True when the swipe step from a to b passes within r of centre c: the
 * nearest point of the segment to c, not just its ends, so a fast swipe whose
 * two samples land either side of a piece still cuts it.
 */
export function cutsThrough(a: Point, b: Point, c: Point, r: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2));
  return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y) <= r;
}

/**
 * The two halves' velocities after a cut: each keeps the piece's own
 * velocity and gains PART_SPEED sideways from the swipe's line, one to
 * each side, so the halves part along the cut.
 */
export function partVelocities(v: Point, swipe: Point): [Point, Point] {
  const len = Math.hypot(swipe.x, swipe.y) || 1;
  const nx = -swipe.y / len;
  const ny = swipe.x / len;
  return [
    { x: v.x + nx * PART_SPEED, y: v.y + ny * PART_SPEED },
    { x: v.x - nx * PART_SPEED, y: v.y - ny * PART_SPEED },
  ];
}

/**
 * The launch velocity that carries a piece from `from` to `to` in `seconds`
 * under gravity g (units a second squared, down positive): a lob that lands
 * where it was aimed.
 */
export function lob(from: Point, to: Point, seconds: number, g: number): Point {
  return { x: (to.x - from.x) / seconds, y: (to.y - from.y) / seconds - 0.5 * g * seconds };
}

/** What the Craving is doing after a cut. */
export function afterCut(cuts: number): { cuts: number; deflate: boolean } {
  const next = cuts + 1;
  return { cuts: next, deflate: next >= CUTS_TO_POP };
}
