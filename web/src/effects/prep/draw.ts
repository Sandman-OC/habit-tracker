import type { Graphics } from 'pixi.js';

/**
 * Drawings Knife Rush and Prep Rhythm share: the chef's knife, the
 * vegetables, their slices and the meal box. Each draws around (0, 0) into a
 * Graphics the caller positions.
 */

export const STEEL = 0xdfe6ee;
export const CARROT = 0xff8a1f;
export const LEAF = 0x4fc24a;
export const ONION = 0xc98ad6;
export const ONION_FLESH = 0xf6ecf8;
export const BOX = 0x2c3b2e;
export const GOLD = 0xffcc33;
export const PREP_GREEN = 0x9be15d;

/** A chef's knife, edge down, tip pointing along +x; `len` is tip to pommel. */
export function drawKnife(g: Graphics, len: number) {
  const handle = len * 0.34;
  const blade = len - handle;
  const h = len * 0.16;
  g.roundRect(-handle, -h * 0.28, handle, h * 0.42, h * 0.2)
    .fill(0x3a2418)
    .stroke({ width: 2, color: 0x000000 });
  for (const f of [0.3, 0.62]) g.circle(-handle * f, -h * 0.07, h * 0.06).fill(0xd8d8d8);
  // Bolster, then the blade: a straight spine and a belly curving up to the tip.
  g.rect(-3, -h * 0.34, 6, h * 0.55).fill(0x9aa3ad);
  g.moveTo(2, -h * 0.3)
    .lineTo(blade, -h * 0.22)
    .quadraticCurveTo(blade * 0.78, h * 0.62, 2, h * 0.7)
    .closePath()
    .fill(STEEL)
    .stroke({ width: 2, color: 0x000000 });
  g.moveTo(6, h * 0.58).quadraticCurveTo(blade * 0.74, h * 0.5, blade * 0.97, -h * 0.16).stroke({ width: 1.5, color: 0xffffff, alpha: 0.9 });
}

export function drawCarrot(g: Graphics, s: number) {
  g.poly([-s * 0.9, -s * 0.2, s * 0.9, -s * 0.05, s * 0.9, s * 0.05, -s * 0.9, s * 0.2])
    .fill(CARROT)
    .stroke({ width: 2, color: 0x000000 });
  g.poly([-s * 0.9, -s * 0.2, -s * 0.95, s * 0.2, -s * 1.25, s * 0.05]).fill(CARROT);
  for (const a of [-0.5, 0, 0.5]) g.moveTo(-s * 0.9, 0).lineTo(-s * 0.9 - Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5 - s * 0.15).stroke({ width: 4, color: LEAF, cap: 'round' });
  for (const x of [-0.4, 0, 0.4]) g.moveTo(s * x, -s * 0.13).lineTo(s * x + s * 0.08, -s * 0.02).stroke({ width: 1.5, color: 0xc05a00 });
}

export function drawOnion(g: Graphics, s: number) {
  g.circle(0, 0, s * 0.55).fill(ONION).stroke({ width: 2, color: 0x000000 });
  g.moveTo(0, -s * 0.55).lineTo(-s * 0.08, -s * 0.85).lineTo(s * 0.06, -s * 0.8).closePath().fill(0xa8d86a);
  for (const r of [0.25, 0.42]) g.arc(0, 0, s * r, -2.6, -0.5).stroke({ width: 1.5, color: 0xffffff, alpha: 0.55 });
}

export function drawTomato(g: Graphics, s: number) {
  g.circle(0, 0, s * 0.5).fill(0xff4d4d).stroke({ width: 2, color: 0x000000 });
  g.star(0, -s * 0.42, 5, s * 0.2, s * 0.08).fill(LEAF);
  g.circle(-s * 0.18, -s * 0.15, s * 0.1).fill({ color: 0xffffff, alpha: 0.5 });
}

export function drawPepper(g: Graphics, s: number) {
  g.roundRect(-s * 0.45, -s * 0.4, s * 0.9, s * 0.85, s * 0.3).fill(0x3fbf4a).stroke({ width: 2, color: 0x000000 });
  g.rect(-s * 0.06, -s * 0.62, s * 0.12, s * 0.25).fill(0x2d7a2d);
  g.moveTo(-s * 0.15, -s * 0.3).lineTo(-s * 0.15, s * 0.3).stroke({ width: 2, color: 0xffffff, alpha: 0.4 });
}

export type Veg = 'carrot' | 'onion' | 'tomato' | 'pepper';
export const VEGS: readonly Veg[] = ['carrot', 'onion', 'tomato', 'pepper'];
const DRAW: Record<Veg, (g: Graphics, s: number) => void> = { carrot: drawCarrot, onion: drawOnion, tomato: drawTomato, pepper: drawPepper };
export const drawVeg = (g: Graphics, veg: Veg, s: number) => DRAW[veg](g, s);
/** The colour a vegetable's slices show. */
export const SLICE: Record<Veg, number> = { carrot: CARROT, onion: ONION_FLESH, tomato: 0xff6b5b, pepper: 0x7ad86a };

/**
 * A paper-thin slice, seen at `turn` (0 face on, 1 edge on), at (x, y).
 * Thin slices read as flat discs that flicker as they tumble.
 */
export function drawSlice(g: Graphics, x: number, y: number, r: number, turn: number, rot: number, colour: number, alpha = 1) {
  const ry = Math.max(0.6, r * Math.abs(Math.cos(turn * Math.PI)));
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const pts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * ry;
    pts.push(x + px * c - py * n, y + px * n + py * c);
  }
  g.poly(pts).fill({ color: colour, alpha }).stroke({ width: 1, color: 0x000000, alpha: 0.6 * alpha });
}

/**
 * A meal box `w` wide with its bottom edge at y = 0; `lid` runs from 0 (open,
 * standing up behind) to 1 (shut). `fill` from 0 to 1 heaps food inside.
 */
export function drawMealBox(g: Graphics, w: number, lid: number, gold: boolean, fill = 0) {
  const h = w * 0.5;
  const body = gold ? GOLD : BOX;
  const rim = gold ? 0xfff1b8 : 0x9be15d;
  if (fill > 0) {
    // Food heaped in three compartments.
    const heap = [0xff8a1f, 0xf6ecf8, 0x7ad86a];
    for (let i = 0; i < 3; i++) {
      const cx = -w * 0.32 + i * w * 0.32;
      g.ellipse(cx, -h * 0.85, w * 0.14, h * 0.32 * Math.min(1, fill * 3 - i)).fill(heap[i]!);
    }
  }
  g.roundRect(-w / 2, -h, w, h, w * 0.08)
    .fill(body)
    .stroke({ width: 3, color: 0x000000 });
  g.moveTo(-w / 2 + 6, -h + 5).lineTo(w / 2 - 6, -h + 5).stroke({ width: 3, color: rim, alpha: 0.9 });
  for (const f of [-1 / 6, 1 / 6]) g.moveTo(w * f, -h + 8).lineTo(w * f, -6).stroke({ width: 2, color: 0x000000, alpha: 0.35 });
  // The lid hovers above the box while it is open and drops flat onto it as it shuts.
  const lh = h * 0.22;
  const lift = (1 - lid) * h * 0.9;
  const tilt = (1 - lid) * -0.14;
  const c = Math.cos(tilt);
  const n = Math.sin(tilt);
  const cy = -h - lh / 2 - lift;
  const at = (x: number, y: number) => [x * c - y * n, cy + x * n + y * c];
  const hw = w / 2 + 4;
  g.poly([...at(-hw, -lh / 2), ...at(hw, -lh / 2), ...at(hw, lh / 2), ...at(-hw, lh / 2)])
    .fill(gold ? 0xffe07a : 0x3d5240)
    .stroke({ width: 3, color: 0x000000 });
  const [rx1, ry1] = at(-w * 0.15, 0);
  const [rx2, ry2] = at(w * 0.15, 0);
  g.moveTo(rx1!, ry1!).lineTo(rx2!, ry2!).stroke({ width: 3, color: rim });
}
