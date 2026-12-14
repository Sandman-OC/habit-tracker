import type { Graphics } from 'pixi.js';

/**
 * The walking habit's drawings, made in code from plain shapes: the sneaker
 * that Stride Dash stamps down, the runner and the Couch Wraith of Couch
 * Escape. They copy no existing character or brand.
 */

export const WALK_YELLOW = 0xf5e050;
const INK = 0x111018;
const SOLE = 0xf4f4f6;

/** A side-on running shoe, toe to the right, about 140 wide and 70 tall, its sole's middle at the origin. */
export function drawSneaker(g: Graphics) {
  // Upper: heel at the left, rising to the ankle collar, sloping down to a rounded toe.
  g.moveTo(-66, -8)
    .lineTo(-64, -46)
    .quadraticCurveTo(-58, -58, -40, -56)
    .lineTo(-22, -50)
    .quadraticCurveTo(-4, -44, 10, -30)
    .lineTo(40, -22)
    .quadraticCurveTo(70, -16, 70, -4)
    .lineTo(70, -2)
    .lineTo(-66, -2)
    .closePath()
    .fill(WALK_YELLOW)
    .stroke({ width: 5, color: INK, join: 'round' });
  // Toe cap and heel counter.
  g.moveTo(40, -22).quadraticCurveTo(70, -16, 70, -4).lineTo(34, -4).closePath().fill(0xfff6b8).stroke({ width: 3, color: INK, join: 'round' });
  g.moveTo(-66, -8).lineTo(-64, -40).quadraticCurveTo(-48, -30, -46, -4).lineTo(-66, -4).closePath().fill(0xd9bf2a).stroke({ width: 3, color: INK, join: 'round' });
  // Two side stripes and the laces.
  for (const dx of [0, 14]) g.moveTo(-34 + dx, -4).lineTo(-16 + dx, -40).stroke({ width: 6, color: INK, cap: 'round' });
  for (let i = 0; i < 3; i++) g.moveTo(-18 + i * 9, -48 + i * 5).lineTo(-8 + i * 9, -42 + i * 5).stroke({ width: 3.5, color: 0xffffff, cap: 'round' });
  // A thick white sole with a dark tread line.
  g.roundRect(-70, -4, 144, 16, 7).fill(SOLE).stroke({ width: 5, color: INK });
  g.moveTo(-62, 8).lineTo(66, 8).stroke({ width: 2, color: 0x9a9aa8 });
}

/**
 * The runner, side-on facing right, feet at the origin and about 120 tall.
 * stride is a phase in radians: the legs and arms swing with its sine, so
 * each tap moves one leg forward. lean tips the body into the run, 0 to 1.
 */
export function drawRunner(g: Graphics, stride: number, lean: number) {
  const s = Math.sin(stride);
  const hipX = 0;
  const hipY = -56;
  const tilt = 0.12 + 0.25 * lean;
  const shX = hipX + Math.sin(tilt) * 40;
  const shY = hipY - Math.cos(tilt) * 40;
  const limb = (x0: number, y0: number, a1: number, l1: number, a2: number, l2: number, colour: number, w: number) => {
    const kx = x0 + Math.sin(a1) * l1;
    const ky = y0 + Math.cos(a1) * l1;
    const fx = kx + Math.sin(a2) * l2;
    const fy = ky + Math.cos(a2) * l2;
    g.moveTo(x0, y0).lineTo(kx, ky).lineTo(fx, fy).stroke({ width: w + 5, color: INK, cap: 'round', join: 'round' });
    g.moveTo(x0, y0).lineTo(kx, ky).lineTo(fx, fy).stroke({ width: w, color: colour, cap: 'round', join: 'round' });
    return { x: fx, y: fy, a: a2 };
  };
  const foot = (p: { x: number; y: number }, front: boolean) => {
    g.roundRect(p.x - 6, p.y - 5, 22, 10, 4).fill(front ? WALK_YELLOW : 0xc9b43a).stroke({ width: 3, color: INK });
  };
  // Far leg and arm first, darker, so the near ones read in front.
  const back = limb(hipX, hipY, -0.9 * s, 30, -0.9 * s - 0.5 - 0.6 * Math.max(0, s), 30, 0x2a2f55, 9);
  foot(back, false);
  limb(shX, shY, 0.9 * s, 20, 0.9 * s + 1.4, 18, 0x9a7f20, 7);
  // Torso, a hooded top.
  g.moveTo(hipX, hipY).lineTo(shX, shY).stroke({ width: 22, color: INK, cap: 'round' });
  g.moveTo(hipX, hipY).lineTo(shX, shY).stroke({ width: 16, color: 0xe8d040, cap: 'round' });
  const front = limb(hipX, hipY, 0.9 * s, 30, 0.9 * s - 0.5 - 0.6 * Math.max(0, -s), 30, 0x3a4170, 9);
  foot(front, true);
  // Head with a sweatband.
  const hx = shX + Math.sin(tilt) * 16;
  const hy = shY - Math.cos(tilt) * 16;
  g.circle(hx, hy, 12).fill(0xf0c8a0).stroke({ width: 3.5, color: INK });
  g.moveTo(hx - 12, hy - 4).lineTo(hx + 12, hy - 6).stroke({ width: 5, color: 0xffffff });
  g.circle(hx + 6, hy - 1, 2).fill(INK);
  limb(shX, shY, -0.9 * s, 20, -0.9 * s + 1.4, 18, WALK_YELLOW, 7);
}

/** The runner mid flying kick, facing left toward the Wraith: one leg out straight, the other tucked. Hips at the origin. */
export function drawKicker(g: Graphics) {
  const seg = (pts: number[], colour: number, w: number) => {
    g.poly(pts, false).stroke({ width: w + 5, color: INK, cap: 'round', join: 'round' });
    g.poly(pts, false).stroke({ width: w, color: colour, cap: 'round', join: 'round' });
  };
  seg([0, 0, 18, 18, 0, 34], 0x2a2f55, 9);
  seg([20, -30, 34, -10, 46, -24], 0x9a7f20, 7);
  g.moveTo(0, 0).lineTo(22, -34).stroke({ width: 22, color: INK, cap: 'round' });
  g.moveTo(0, 0).lineTo(22, -34).stroke({ width: 16, color: 0xe8d040, cap: 'round' });
  g.circle(34, -48, 12).fill(0xf0c8a0).stroke({ width: 3.5, color: INK });
  g.moveTo(22, -52).lineTo(46, -50).stroke({ width: 5, color: 0xffffff });
  seg([0, 0, -30, 4, -60, 6], 0x3a4170, 9);
  g.roundRect(-74, 0, 20, 12, 4).fill(WALK_YELLOW).stroke({ width: 3, color: INK });
  seg([20, -30, 6, -48, -10, -56], WALK_YELLOW, 7);
}

const WRAITH = 0x6e5a8c;
const WRAITH_DARK = 0x4a3b63;
const CUSHION = 0x9c86bd;
const GLOW = 0xd8ff6a;

/**
 * The Couch Wraith: a sagging sofa come to life, the couch you never got off,
 * floating on a ghostly tail, with two glowing eyes in its backrest and a
 * drooping mouth. Its cushion hands reach right toward the runner on long
 * stretchy arms; reach runs from 0 (tucked at its sides) to 1 (stretched out
 * by `armLength`). Drawn about 220 wide, its seat's middle at the origin.
 * wobble is a phase that makes its tail wave.
 */
export function drawWraith(g: Graphics, reach: number, armLength: number, wobble: number, caught = false) {
  // The ghost tail under the seat, waving.
  g.moveTo(-90, 20);
  for (let i = 0; i <= 6; i++) {
    const x = -90 + i * 30;
    g.quadraticCurveTo(x + 15, 70 + Math.sin(wobble + i) * 12 + (i % 2) * 14, x + 30, 20);
  }
  g.closePath().fill({ color: WRAITH_DARK, alpha: 0.85 });
  // Backrest: sagging in the middle like a worn couch.
  g.moveTo(-104, 4)
    .lineTo(-100, -92)
    .quadraticCurveTo(-60, -112, 0, -96)
    .quadraticCurveTo(60, -112, 100, -92)
    .lineTo(104, 4)
    .closePath()
    .fill(WRAITH)
    .stroke({ width: 5, color: INK, join: 'round' });
  // Button tufting on the backrest.
  for (const [x, y] of [
    [-56, -72],
    [56, -72],
    [-30, -40],
    [30, -40],
  ] as const)
    g.circle(x, y, 3).fill(WRAITH_DARK);
  // Seat cushions, sagging.
  g.roundRect(-96, -10, 94, 34, 14).fill(CUSHION).stroke({ width: 4, color: INK });
  g.roundRect(2, -10, 94, 34, 14).fill(CUSHION).stroke({ width: 4, color: INK });
  // Armrests, rolled.
  for (const x of [-118, 98]) g.roundRect(x, -44, 22, 70, 11).fill(WRAITH).stroke({ width: 4, color: INK });
  // Eyes and a drooping mouth in the backrest.
  const eyeY = -66;
  for (const x of [-26, 26]) {
    g.ellipse(x, eyeY, 13, caught ? 6 : 10).fill(INK);
    g.ellipse(x, eyeY, 7, caught ? 3 : 5).fill(GLOW);
  }
  g.moveTo(-30, -30)
    .quadraticCurveTo(0, caught ? -46 : -20, 30, -30)
    .stroke({ width: 5, color: INK, cap: 'round' });
  // Arms: from each armrest, reaching right and wavering, ending in a square cushion hand.
  const r = Math.max(0, Math.min(1, reach));
  for (const [i, baseY] of [
    [0, -30],
    [1, 6],
  ] as const) {
    const startX = 100;
    const endX = startX + 30 + r * armLength;
    const endY = baseY - 10 + Math.sin(wobble * 1.6 + i * 2) * 10;
    const midX = (startX + endX) / 2;
    const midY = baseY + 26 * Math.sin(wobble + i);
    g.moveTo(startX, baseY).quadraticCurveTo(midX, midY, endX, endY).stroke({ width: 15, color: INK, cap: 'round' });
    g.moveTo(startX, baseY).quadraticCurveTo(midX, midY, endX, endY).stroke({ width: 9, color: WRAITH, cap: 'round' });
    g.roundRect(endX - 6, endY - 20, 38, 40, 12).fill(CUSHION).stroke({ width: 4, color: INK });
    // Seam stitching along the hand, and two stubby cushion fingers.
    g.moveTo(endX + 2, endY - 12).lineTo(endX + 24, endY - 12).stroke({ width: 2, color: WRAITH_DARK });
    for (const fy of [-14, 6]) g.roundRect(endX + 28, endY + fy, 14, 10, 5).fill(CUSHION).stroke({ width: 3, color: INK });
  }
}
