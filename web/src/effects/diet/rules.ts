/**
 * Craving Cutter's rules, from the approved plans: the Craving hurls junk food
 * down at your plate; a swipe through a piece cuts it into two halves; ten
 * cuts and the Craving staggers under FINISH HIM until one swipe through its
 * body slices it in two along the swipe's line; the pieces puff into
 * confetti and it puffs back up.
 * Distances are in the plan's 360 x 700 phone units, times in seconds.
 */

export const CUTS_TO_FINISH = 10;
/** From the tenth cut to FINISH HIM slamming in: the Craving reels dizzy first. */
export const STAGGER_S = 0.5;
/** After the slice's impact frames, world time stays still this long with only the cut line glowing. */
export const STILL_BEAT_S = 0.8;
/** A third cut within this many seconds of the first is a Heavy hit. */
export const HEAVY_WINDOW_S = 1;
export const HEAVY_CHAIN = 3;
/** From the pieces puffing into confetti to the Craving puffing back up with its cuts reset. */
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
export const throwGap = (cuts: number) => 1.2 - 0.04 * Math.min(cuts, CUTS_TO_FINISH);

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

/** The Craving's count after a cut, and whether that cut brings on FINISH HIM. */
export function afterCut(cuts: number): { cuts: number; finishHim: boolean } {
  const next = cuts + 1;
  return { cuts: next, finishHim: next === CUTS_TO_FINISH };
}

/**
 * How hard a cut at `now` lands, given the times of the cuts since the last
 * Heavy one: the third within HEAVY_WINDOW_S is Heavy and starts a fresh
 * count, so each Heavy hit takes three quick cuts of its own.
 */
export function chainCut(chain: readonly number[], now: number): { chain: number[]; heavy: boolean } {
  const next = [...chain.filter((t) => now - t < HEAVY_WINDOW_S), now];
  return next.length >= HEAVY_CHAIN ? { chain: [], heavy: true } : { chain: next, heavy: false };
}

/** An ellipse: the Craving's body in its own drawing units. */
export interface Body {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** The bun-and-grin body of drawCraving, without its arms, tail and horns. */
export const CRAVING_BODY: Body = { x: 0, y: -16, rx: 70, ry: 58 };

/**
 * How near the body's middle a slice must pass, as a share of the way out to
 * its edge: a swipe that only clips the rim leaves no second piece worth
 * the name, so it misses.
 */
export const SLICE_DEPTH = 0.8;

/**
 * True when one swipe step from a to b, in the body's own units, slices the
 * body in two: it passes through the inner SLICE_DEPTH of the ellipse, so
 * its line leaves body on both sides. Speed is checked apart, by isSlash.
 */
export function slicesBody(a: Point, b: Point, body: Body): boolean {
  const n = (p: Point) => ({ x: (p.x - body.x) / body.rx, y: (p.y - body.y) / body.ry });
  return cutsThrough(n(a), n(b), { x: 0, y: 0 }, SLICE_DEPTH);
}

/** Which side of the line through a and b the point p is on: 1 or -1, 0 on the line. */
export function sideOf(a: Point, b: Point, p: Point): -1 | 0 | 1 {
  const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return c > 0 ? 1 : c < 0 ? -1 : 0;
}

/**
 * The cut's frame for the pieces: d runs along the line, pointing downhill
 * (the way the top piece slides off; for a level cut, the way the swipe
 * went), and n is the unit normal toward the top piece, the side y falls
 * on (screen y grows downward); for an upright cut, the left side.
 */
export function cutFrame(a: Point, b: Point): { d: Point; n: Point } {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  if (d.y < 0) d = { x: -d.x, y: -d.y };
  let n = { x: d.y, y: -d.x };
  if (n.y > 0 || (n.y === 0 && n.x > 0)) n = { x: -n.x, y: -n.y };
  return { d, n };
}
