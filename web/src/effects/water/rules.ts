import type { Checkin } from '../../api.ts';

/**
 * The water habit's numbers: what Tidal Burst prints, and how Tidal Cannon's
 * pressure builds until the Drought Ghoul bursts. Pure functions, so the unit
 * tests read the same numbers the effect and the activity use.
 */

/** Tidal Burst's line: one glass a night is HYDRATED; a raised water target counts glasses. */
export function waterLine(c: Pick<Checkin, 'seq' | 'targetCount'>): string {
  return c.targetCount > 1 ? `GLASS ${c.seq} / ${c.targetCount}` : 'HYDRATED';
}

/** Pressure, 0 to 1, that a second of spray on the ghoul adds: a steady stream bursts it in about 2.6 seconds. */
export const PRESSURE_PER_S = 0.38;
/** The gauge reads this many PSI at the burst. */
export const BURST_PSI = 120;
/** Seconds from a burst until the next ghoul starts to rise. */
export const RESPAWN_S = 2.6;
/** Seconds a new ghoul takes to climb out of the ground. */
export const RISE_S = 0.7;
/** The gauge's two warning beats, where the ghoul gurgles and an impact frame flashes. */
export const BEATS = 3;

export const psiOf = (pressure: number) => Math.round(Math.min(1, Math.max(0, pressure)) * BURST_PSI);

/** How much wider the ghoul is at this pressure: up to 1.75 times just before it bursts. */
export const swellOf = (pressure: number) => 1 + 0.75 * Math.min(1, Math.max(0, pressure)) ** 1.4;

/** Which third of the gauge the pressure is in: crossing into a new one plays a beat. */
export const beatOf = (pressure: number) => Math.min(BEATS - 1, Math.floor(Math.max(0, pressure) * BEATS));

export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  r: number;
}

/**
 * Where a stream fired from origin along the unit vector dir first meets any
 * of the circles, or null if it misses them all.
 */
export function streamHit(origin: Point, dir: Point, circles: readonly Circle[]): (Point & { t: number }) | null {
  let best: (Point & { t: number }) | null = null;
  for (const c of circles) {
    const ox = origin.x - c.x;
    const oy = origin.y - c.y;
    const b = ox * dir.x + oy * dir.y;
    const disc = b * b - (ox * ox + oy * oy - c.r * c.r);
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0 && (!best || t < best.t)) best = { t, x: origin.x + dir.x * t, y: origin.y + dir.y * t };
  }
  return best;
}

/** The aim from the nozzle to the finger, kept pointing upward so a finger below the cannon still sprays forward. */
export function aimFrom(nozzle: Point, finger: Point): Point {
  const dx = finger.x - nozzle.x;
  const dy = Math.min(finger.y - nozzle.y, -24);
  const len = Math.hypot(dx, dy);
  return { x: dx / len, y: dy / len };
}
