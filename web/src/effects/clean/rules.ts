/**
 * The numbers behind Clean spaces' tick and its activity, Scrub Down: a grid of grime over
 * the screen that a finger wipes as it moves, the patches that count as clean,
 * when the cleaner bottle comes out, and the stages of the Dust Tyrant's
 * reaction to the spray. Pure functions, so the unit tests
 * read the same numbers the game uses.
 */

/**
 * How Sparkle Sweep colours the week line: gold on the tick that meets the
 * week's quota, pale blue past it, white before it.
 */
export function sweepTone(c: { weekSeq: number; targetCount: number; extra: boolean }): 'quota' | 'extra' | 'count' {
  if (c.extra) return 'extra';
  return c.weekSeq === c.targetCount ? 'quota' : 'count';
}

/** Grime cells are this many pixels square. */
export const CELL_PX = 24;
/** The scrubbing pad's reach from the finger, in pixels. */
export const PAD_RADIUS_PX = 46;
/**
 * The share of a cell's grime one pass of the pad straight over it wipes.
 * Below 1, so each stretch needs a second pass: back and forth.
 */
export const WIPE_PER_PASS = 0.55;
/** The screen is split into this many patches across and down; each clean patch knocks one piece of junk off the Tyrant. */
export const PATCH_COLS = 3;
export const PATCH_ROWS = 4;
export const JUNK = PATCH_COLS * PATCH_ROWS;
/** A patch is clean once its grime averages this or less. */
export const PATCH_CLEAN_AT = 0.2;
/** Once this share of the screen is clean the grime stops and the cleaner bottle slides in. */
export const POLISH_AT = 0.7;

/**
 * The Tyrant's reaction to the spray, in seconds of game time from the tap
 * that sprays. Long on purpose: the spray is meant to be uncomfortable to
 * watch, not a quick win.
 * - spray: three heavy spritzes of mist.
 * - howl: the grin tears open into a scream.
 * - writhe: twisting, jerking spasms; it claws at the floor and its crown slides off.
 * - burn: foam, smoke, scorch and pits; it sags and shrinks in steps.
 * - gurgle: the howls weaken into gurgles and it twitches.
 * - puddle: it collapses into a fizzing grey puddle.
 * - sparkle: the puddle evaporates into sparkles, キラーン, SPOTLESS.
 */
export const ACID_STAGES = [
  { stage: 'spray', at: 0 },
  { stage: 'howl', at: 1.6 },
  { stage: 'writhe', at: 4 },
  { stage: 'burn', at: 7.4 },
  { stage: 'gurgle', at: 10.6 },
  { stage: 'puddle', at: 12.6 },
  { stage: 'sparkle', at: 14 },
] as const;
export type AcidStage = (typeof ACID_STAGES)[number]['stage'];
/** Seconds from the spray until fresh grime and the Tyrant return. */
export const ACID_S = 15.2;
/** When each of the three spritzes lands, in seconds from the tap. */
export const SPRITZ_AT = [0, 0.45, 0.9] as const;

/** The reaction's stage `t` seconds after the spray, or null once it is over. */
export function acidStage(t: number): AcidStage | null {
  if (t < 0 || t >= ACID_S) return null;
  let at: AcidStage = 'spray';
  for (const s of ACID_STAGES) if (t >= s.at) at = s.stage;
  return at;
}

export interface Grime {
  cols: number;
  rows: number;
  /** Grime per cell, 0 (clean) to 1, row by row. */
  dirt: Float32Array;
}

/** A screen of w x h pixels covered in grime. */
export function newGrime(w: number, h: number): Grime {
  const cols = Math.ceil(w / CELL_PX);
  const rows = Math.ceil(h / CELL_PX);
  return { cols, rows, dirt: new Float32Array(cols * rows).fill(1) };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Wipes grime along the finger's move from a to b, in pixels. A cell loses
 * WIPE_PER_PASS for each pad's width of travel spent over it, so a pass
 * straight across its centre wipes WIPE_PER_PASS and holding still wipes
 * nothing. Returns how much grime came off, in cells.
 */
export function scrub(g: Grime, a: Point, b: Point): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return 0;
  // Sample the move in short steps so a fast swipe wipes every cell it crosses.
  const steps = Math.max(1, Math.ceil(len / (CELL_PX / 3)));
  const stepLen = len / steps;
  const perStep = (WIPE_PER_PASS * stepLen) / (2 * PAD_RADIUS_PX);
  const reach = Math.ceil(PAD_RADIUS_PX / CELL_PX);
  let removed = 0;
  for (let s = 0; s < steps; s++) {
    const q = (s + 0.5) / steps;
    const x = a.x + (b.x - a.x) * q;
    const y = a.y + (b.y - a.y) * q;
    const cx = Math.floor(x / CELL_PX);
    const cy = Math.floor(y / CELL_PX);
    for (let j = cy - reach; j <= cy + reach; j++) {
      if (j < 0 || j >= g.rows) continue;
      for (let i = cx - reach; i <= cx + reach; i++) {
        if (i < 0 || i >= g.cols) continue;
        const d = Math.hypot((i + 0.5) * CELL_PX - x, (j + 0.5) * CELL_PX - y);
        if (d > PAD_RADIUS_PX) continue;
        const k = j * g.cols + i;
        const before = g.dirt[k]!;
        const after = Math.max(0, before - perStep);
        g.dirt[k] = after;
        removed += before - after;
      }
    }
  }
  return removed;
}

/** The share of the screen wiped clean, 0 to 1. */
export function cleanShare(g: Grime): number {
  let left = 0;
  for (const d of g.dirt) left += d;
  return 1 - left / g.dirt.length;
}

/** Which patches are clean, row by row: PATCH_COLS x PATCH_ROWS of them. */
export function cleanPatches(g: Grime): boolean[] {
  const sums = new Array<number>(JUNK).fill(0);
  const counts = new Array<number>(JUNK).fill(0);
  for (let j = 0; j < g.rows; j++) {
    const pj = Math.min(PATCH_ROWS - 1, Math.floor((j * PATCH_ROWS) / g.rows));
    for (let i = 0; i < g.cols; i++) {
      const pi = Math.min(PATCH_COLS - 1, Math.floor((i * PATCH_COLS) / g.cols));
      sums[pj * PATCH_COLS + pi]! += g.dirt[j * g.cols + i]!;
      counts[pj * PATCH_COLS + pi]!++;
    }
  }
  return sums.map((s, p) => s / counts[p]! <= PATCH_CLEAN_AT);
}

export const polished = (g: Grime) => cleanShare(g) >= POLISH_AT;
