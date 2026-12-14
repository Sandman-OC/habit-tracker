import type { Graphics } from 'pixi.js';

/**
 * The barbell and the cracks it leaves, drawn in code for both the gym's
 * check-off effect (Iron Drop) and its activity (Iron Slam).
 */

const PLATE_COLOURS = [0xd7263d, 0x2d5bd7, 0xf2c14e, 0x2a9d5c, 0x26232e, 0xe4e1ea];

/**
 * Draws a barbell centred on (0, 0), `len` wide, with `plates` plates a side.
 * `bend` bows the bar: positive sags the ends down, as when it lands.
 * `ink` draws it in one flat colour, for an impact frame's silhouette.
 */
export function drawBarbell(g: Graphics, len: number, plates: number, bend = 0, ink?: number) {
  const half = len / 2;
  const u = len / 300;
  const bar = { width: 8 * u, color: ink ?? 0xc9ccd6, cap: 'round' as const };
  g.moveTo(-half, bend).quadraticCurveTo(0, -bend, half, bend).stroke(bar);
  if (ink === undefined) g.moveTo(-half * 0.7, bend * 0.3 - 2 * u).quadraticCurveTo(0, -bend - 2 * u, half * 0.7, bend * 0.3 - 2 * u).stroke({ width: 2 * u, color: 0xffffff, alpha: 0.5 });
  for (const side of [-1, 1]) {
    for (let n = 0; n < plates; n++) {
      // Plates stack outwards from the collar, each a little smaller.
      const x = side * (half * 0.8 - n * 13 * u);
      const h = (80 - Math.min(n, 4) * 8) * u;
      g.roundRect(x - 6 * u, bend - h / 2, 12 * u, h, 3 * u).fill(ink ?? PLATE_COLOURS[n % PLATE_COLOURS.length]!);
      if (ink === undefined) g.rect(x - 5 * u, bend - h / 2 + 3 * u, 3 * u, h - 6 * u).fill({ color: 0xffffff, alpha: 0.25 });
    }
    g.rect(side * (half * 0.8 + 8 * u) - 4 * u, bend - 8 * u, 8 * u, 16 * u).fill(ink ?? 0x888888);
  }
}

export type Path = { x: number; y: number }[];

/**
 * Jagged crack lines from (x, y), each forking once or twice, spread over
 * the angles from `a0` to `a1` (radians, 0 pointing right, down positive).
 */
export function crackPaths(x: number, y: number, count: number, reach: number, a0 = 0, a1 = Math.PI * 2): Path[] {
  const paths: Path[] = [];
  for (let i = 0; i < count; i++) {
    let a = a0 + ((i + 0.5) / count) * (a1 - a0) + (Math.random() - 0.5) * 0.3;
    const len = reach * (0.55 + Math.random() * 0.45);
    const main: Path = [{ x, y }];
    let px = x;
    let py = y;
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      a += (Math.random() - 0.5) * 0.7;
      px += Math.cos(a) * (len / steps);
      py += Math.sin(a) * (len / steps);
      main.push({ x: px, y: py });
      if (s === 3 || (s === 5 && Math.random() < 0.5)) {
        const b = a + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.4);
        const fork: Path = [{ x: px, y: py }];
        let fx = px;
        let fy = py;
        for (let k = 0; k < 3; k++) {
          fx += Math.cos(b + (Math.random() - 0.5) * 0.6) * (len / steps) * 0.8;
          fy += Math.sin(b + (Math.random() - 0.5) * 0.6) * (len / steps) * 0.8;
          fork.push({ x: fx, y: fy });
        }
        paths.push(fork);
      }
    }
    paths.push(main);
  }
  return paths;
}

/** Strokes each path up to `grow` (0 to 1) of its points: a crack spreading out. */
export function strokePaths(g: Graphics, paths: Path[], grow: number, width: number, color: number, alpha = 1) {
  for (const p of paths) {
    const n = Math.max(2, Math.ceil(p.length * grow));
    g.moveTo(p[0]!.x, p[0]!.y);
    for (let i = 1; i < Math.min(n, p.length); i++) g.lineTo(p[i]!.x, p[i]!.y);
    g.stroke({ width, color, alpha, cap: 'round', join: 'round' });
  }
}
