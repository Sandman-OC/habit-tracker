/**
 * The numbers behind the softdev habit's effect, Let Him Cook, and its
 * activity, Bug Fry. Pure functions, so the unit tests read the same rules
 * the drawing and the game use.
 */

export interface Point {
  x: number;
  y: number;
}

/** Bugs fried to untangle the Spaghetti Code: one strand comes loose per bug. */
export const BUGS_TO_UNTANGLE = 12;
/** The tangle is made of exactly this many strands, so each fried bug frees its own. */
export const STRANDS = BUGS_TO_UNTANGLE;

/** How far a loose strand has moved from its knot toward a straight line: loose, but still hanging off the tangle. */
export const LOOSE_MORPH = 0.45;

/** A finger is wide: a tap this close to a bug's middle, in CSS pixels, catches it. */
export const TAP_RADIUS = 34;

/** Seconds a flicked bug flies before it lands in the wok. */
export const FLICK_S = 0.45;
/** Seconds the untangled code stays straight before it knots up again. */
export const SNAP_HOLD_S = 2.4;
/** Seconds the strands take to knot back up. */
export const REKNOT_S = 0.8;

/** At most this many bugs crawl at once, and a new one comes out this often. */
export const MAX_BUGS = 4;
export const SPAWN_EVERY_S = 1.1;

/** Glyphs Let Him Cook tosses out of the wok. */
export const GLYPHS = ['{ }', '</>', '=>', ';', '( )', '[ ]', '&&', 'fn', '++', '!=', '#', '0x', '||', '::'] as const;

/**
 * How straight strand `i` is after `fried` bugs this round, from 0 (knotted)
 * to 1 (a straight line of code). Strand i comes loose with the (i+1)th bug;
 * the twelfth snaps them all straight.
 */
export function morphOf(i: number, fried: number): number {
  if (fried >= BUGS_TO_UNTANGLE) return 1;
  return i < fried ? LOOSE_MORPH : 0;
}

/** Points along each strand: enough for a smooth noodle at phone size. */
export const STRAND_POINTS = 72;

export interface TangleBox {
  /** The knot's middle. */
  cx: number;
  cy: number;
  /** The knot's radius. */
  r: number;
}

/**
 * Strand `i` knotted: an open loop of a rosette, looping in and out around
 * the middle, each strand with its own lobes and turn, so twelve of them read
 * as one messy snarl of noodles.
 */
function knotted(i: number, q: number, box: TangleBox): Point {
  const lobes = 3 + (i % 4);
  const turn = (i / STRANDS) * Math.PI * 2;
  const t = q * Math.PI * 2 * 1.1;
  // A second, out-of-step ripple and a small offset per strand keep the loops from lining up into a neat flower.
  const radius = box.r * (0.45 + 0.35 * Math.sin(lobes * t + turn * 1.7) + 0.2 * Math.sin((lobes + 2.3) * t + i));
  const a = t + turn;
  const ox = box.r * 0.12 * Math.cos(i * 2.4);
  const oy = box.r * 0.1 * Math.sin(i * 1.9);
  return { x: box.cx + ox + radius * Math.cos(a), y: box.cy + oy + radius * 0.85 * Math.sin(a) };
}

/**
 * Strand `i` straight: one line of tidy code. The lines stack top to bottom
 * through the knot's box, each indented as code is, left-aligned.
 */
function straight(i: number, q: number, box: TangleBox): Point {
  const gap = (box.r * 1.7) / (STRANDS - 1);
  const indent = [0, 1, 2, 2, 1, 2, 3, 3, 2, 1, 1, 0][i % 12]! * box.r * 0.14;
  const left = box.cx - box.r * 1.05 + indent;
  const len = box.r * (1.2 + ((i * 7) % 5) * 0.18);
  return { x: left + len * q, y: box.cy - box.r * 0.85 + gap * i };
}

/** Strand `i`'s points at straightness `morph` (0 knotted, 1 straight). */
export function strandShape(i: number, morph: number, box: TangleBox): Point[] {
  const m = Math.min(1, Math.max(0, morph));
  return Array.from({ length: STRAND_POINTS }, (_, k) => {
    const q = k / (STRAND_POINTS - 1);
    const a = knotted(i, q, box);
    const b = straight(i, q, box);
    return { x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m };
  });
}

/**
 * The bug a tap at `p` catches: the nearest one within TAP_RADIUS of its
 * middle, or null when the tap lands on nothing.
 */
export function bugAt<T extends Point>(p: Point, bugs: readonly T[]): T | null {
  let best: T | null = null;
  let bestD = TAP_RADIUS;
  for (const b of bugs) {
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d <= bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/**
 * Where a flicked bug is `t` seconds after the tap: an arc from where it was
 * caught up over and down into the wok's mouth, landing at FLICK_S.
 */
export function flickAt(from: Point, wok: Point, t: number): Point {
  const p = Math.min(1, Math.max(0, t / FLICK_S));
  // The arc peaks this far above the higher of its two ends.
  const lift = 120;
  const top = Math.min(from.y, wok.y) - lift;
  // A quadratic through from, a control point above the midpoint, and wok.
  const cx = (from.x + wok.x) / 2;
  const cy = 2 * top - (from.y + wok.y) / 2;
  const u = 1 - p;
  return {
    x: u * u * from.x + 2 * u * p * cx + p * p * wok.x,
    y: u * u * from.y + 2 * u * p * cy + p * p * wok.y,
  };
}
