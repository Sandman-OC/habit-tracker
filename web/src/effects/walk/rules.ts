/**
 * The walking habit's numbers: how Couch Escape turns alternating thumb taps
 * into running speed, how the Couch Wraith closes in when you slow down, and
 * how long top speed must hold before the flying kick. Pure functions, so the
 * unit tests drive the same run the game plays.
 */

export type Side = 'left' | 'right';

/** A tap's side: the left or right half of the screen. */
export const sideOf = (x: number, width: number): Side => (x < width / 2 ? 'left' : 'right');

/** Strides are counted over this many seconds to read the pace. */
export const PACE_WINDOW_S = 1;
/** Strides a second for full speed: 5 alternating taps, two or three per thumb. */
export const FULL_PACE = 5;
/** Strides in the last second that count as top speed. */
export const TOP_PACE = 4;
/** Seconds at top speed before the flying kick. */
export const KICK_HOLD_S = 5;
/** Below top speed the kick meter drains this many times faster than it fills, so a stumble costs a little, not everything. */
export const HOLD_DRAIN = 2;
/** At this speed the Wraith keeps its distance; slower, it gains. */
export const CRUISE_SPEED = 0.5;
/** How fast the gap changes per unit of speed above or below cruise: standing still, it catches you in 2 seconds from the start. */
export const GAP_RATE = 0.5;
/** The gap at the start of a run, from 0 (its hands on you) to 1 (as far back as it falls). */
export const START_GAP = 0.5;
/** How quickly the shown speed follows the pace, per second. */
const SPEED_EASE = 8;

export interface Run {
  /** Seconds since the run's first tap. */
  time: number;
  lastSide: Side | null;
  /** Times of the strides still inside the pace window. */
  strides: number[];
  /** 0 standing to 1 full speed. */
  speed: number;
  gap: number;
  /** Seconds banked toward the kick. */
  held: number;
}

export const newRun = (): Run => ({ time: 0, lastSide: null, strides: [], speed: 0, gap: START_GAP, held: 0 });

/**
 * A tap on one side. A tap on the other side from the last one is a stride;
 * the same side twice is a stumble and moves you nowhere. The first tap of a
 * run is a stride.
 */
export function tapRun(run: Run, side: Side): { run: Run; stride: boolean } {
  const stride = run.lastSide !== side;
  return {
    stride,
    run: { ...run, lastSide: side, strides: stride ? [...run.strides, run.time] : run.strides },
  };
}

/** Strides inside the pace window ending at the run's time. */
export const paceOf = (run: Run) => run.strides.filter((t) => t > run.time - PACE_WINDOW_S).length;

export const atTop = (run: Run) => paceOf(run) >= TOP_PACE;

export type Outcome = 'running' | 'caught' | 'kick';

/**
 * Moves the run on by dt seconds: speed follows the pace, the Wraith gains
 * below cruise speed and falls back above it, and top speed banks time toward
 * the kick. At a gap of 0 it has caught you; at KICK_HOLD_S banked you kick.
 */
export function stepRun(run: Run, dt: number): { run: Run; outcome: Outcome } {
  const time = run.time + dt;
  const strides = run.strides.filter((t) => t > time - PACE_WINDOW_S);
  const moved = { ...run, time, strides };
  const pace = strides.length;
  const target = Math.min(1, pace / FULL_PACE);
  const speed = run.speed + (target - run.speed) * Math.min(1, dt * SPEED_EASE);
  const gap = Math.min(1, Math.max(0, run.gap + (speed - CRUISE_SPEED) * GAP_RATE * dt));
  const held = pace >= TOP_PACE ? run.held + dt : Math.max(0, run.held - dt * HOLD_DRAIN);
  const next = { ...moved, speed, gap, held };
  const outcome: Outcome = held >= KICK_HOLD_S ? 'kick' : gap <= 0 ? 'caught' : 'running';
  return { run: next, outcome };
}

/** The kick meter, 0 to 1. */
export const kickMeter = (run: Run) => Math.min(1, run.held / KICK_HOLD_S);

/** How far the Wraith's cushion hands reach toward you, 0 (tucked in) to 1 (on your back). */
export const reachOf = (gap: number) => Math.min(1, Math.max(0, 1 - gap / START_GAP)) ** 0.8;

/** Stride Dash's words under ダッ: the habit's half hour, then tickLine()'s line. */
export const STRIDE_TITLE = '30 MIN';

// ---- How the run looks (the second-round games plan, part 6): pure, so the unit tests read the same numbers the game draws. ----

/** The runner's forward lean in radians: upright-ish standing, tipped hard into the run at full speed. */
export const leanOf = (speed: number) => 0.1 + 0.45 * Math.min(1, Math.max(0, speed));

/** How wide the Wraith's eyes open, as a multiple of their resting size: they widen as you speed away. */
export const eyeOpenOf = (speed: number) => 0.7 + 1.1 * Math.min(1, Math.max(0, speed));

/** Seconds in one grab: the arms pull back, lunge, snap back, then rest. */
export const GRAB_WINDUP_S = 0.45;
export const GRAB_LUNGE_S = 0.1;
export const GRAB_SNAP_S = 0.25;
export const GRAB_EVERY_S = 1.4;

export type GrabBeat = 'windup' | 'lunge' | 'snap' | 'rest';

/**
 * Where a grab is `t` seconds into its cycle and how far the arms are off
 * their reach: pulled back (negative) in the wind-up, shot out past it in
 * the lunge, and back to 0 after the snap. Only the drawing uses it: the
 * catch is still the gap's.
 */
export function grabSwing(t: number): { beat: GrabBeat; swing: number } {
  const c = ((t % GRAB_EVERY_S) + GRAB_EVERY_S) % GRAB_EVERY_S;
  const out = (p: number) => 1 - (1 - p) ** 3;
  if (c < GRAB_WINDUP_S) return { beat: 'windup', swing: -0.35 * out(c / GRAB_WINDUP_S) };
  const l = c - GRAB_WINDUP_S;
  if (l < GRAB_LUNGE_S) return { beat: 'lunge', swing: -0.35 + 0.8 * (l / GRAB_LUNGE_S) };
  const s = l - GRAB_LUNGE_S;
  if (s < GRAB_SNAP_S) return { beat: 'snap', swing: 0.45 * (1 - out(s / GRAB_SNAP_S)) };
  return { beat: 'rest', swing: 0 };
}

// ---- The kick, start to finish ----

/** Real seconds of slow-motion wind-up, zoomed on the runner, between a full KICK meter and the leap. */
export const WINDUP_S = 0.4;
/** World speed during the wind-up. */
export const WINDUP_RATE = 0.25;
/** Real milliseconds each x-ray beat holds: one break, one impact frame, one crunch. */
export const XRAY_BEAT_MS = 350;
/** What breaks on each x-ray beat, in order. */
export const XRAY_BREAKS = ['backrest', 'spine', 'legs'] as const;
export type CouchBreak = (typeof XRAY_BREAKS)[number];

/**
 * Breaks shown `ms` real milliseconds into the x-ray: the first lands as
 * the x-ray opens, then one each beat, to all three.
 */
export const breaksAt = (ms: number) => (ms < 0 ? 0 : Math.min(XRAY_BREAKS.length, Math.floor(ms / XRAY_BEAT_MS) + 1));

/** Real milliseconds the x-ray lasts: three beats, then back to colour. */
export const XRAY_MS = XRAY_BREAKS.length * XRAY_BEAT_MS;
