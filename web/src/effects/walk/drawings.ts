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
 * stride is a phase in radians that each footfall moves on by half a turn:
 * the legs and arms swing with its sine. speed (0 to 1) sets how high the
 * knees lift, how hard the arms pump and, through leanOf, how far the body
 * tips into the run. trip (0 to 1) pitches the body forward with the arms
 * thrown out, for a stumble.
 */
export function drawRunner(g: Graphics, stride: number, speed: number, lean: number, trip = 0) {
  const v = Math.min(1, Math.max(0, speed));
  const hipX = 0;
  const hipY = -56;
  const tilt = lean + 0.6 * trip;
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
  // A leg at phase ph: the thigh swings forward and back, further with speed;
  // while it swings forward the knee folds, heel tucked up, and drives high,
  // then the shin reaches out to land and stays straight through the push.
  const leg = (ph: number) => {
    const swing = (0.45 + 0.55 * v) * Math.sin(ph) + 0.25 * v;
    const fold = (0.35 + 1.5 * v) * Math.max(0, Math.cos(ph)) + 0.15;
    return { a1: swing, a2: swing - fold };
  };
  // Arms pump against the legs, elbows bent near square, harder with speed.
  const arm = (ph: number) => {
    const a1 = -(0.35 + 0.75 * v) * Math.sin(ph) + 0.15;
    const out = { a1, a2: a1 + 1.35 + 0.25 * v };
    // A trip throws both arms forward and up to catch the fall.
    return { a1: out.a1 + (2.3 - out.a1) * trip, a2: out.a2 + (2.9 - out.a2) * trip };
  };
  const far = leg(stride + Math.PI);
  const near = leg(stride);
  // Far leg and arm first, darker, so the near ones read in front.
  foot(limb(hipX, hipY, far.a1, 30, far.a2, 30, 0x2a2f55, 9), false);
  const farArm = arm(stride + Math.PI);
  limb(shX, shY, farArm.a1, 20, farArm.a2, 18, 0x9a7f20, 7);
  // Torso, a hooded top.
  g.moveTo(hipX, hipY).lineTo(shX, shY).stroke({ width: 22, color: INK, cap: 'round' });
  g.moveTo(hipX, hipY).lineTo(shX, shY).stroke({ width: 16, color: 0xe8d040, cap: 'round' });
  foot(limb(hipX, hipY, near.a1, 30, near.a2, 30, 0x3a4170, 9), true);
  // Head with a sweatband, eyes wide in a trip.
  const hx = shX + Math.sin(tilt) * 16;
  const hy = shY - Math.cos(tilt) * 16;
  g.circle(hx, hy, 12).fill(0xf0c8a0).stroke({ width: 3.5, color: INK });
  g.moveTo(hx - 12, hy - 4).lineTo(hx + 12, hy - 6).stroke({ width: 5, color: 0xffffff });
  g.circle(hx + 6, hy - 1, 2 + 1.5 * trip).fill(INK);
  const nearArm = arm(stride);
  limb(shX, shY, nearArm.a1, 20, nearArm.a2, 18, WALK_YELLOW, 7);
}

/** The runner crouched for the kick, drawn facing right like the run (the game mirrors it to face the Wraith): knees deep, arms back, coiled. p (0 to 1) is how far down. Feet at the origin. */
export function drawCrouch(g: Graphics, p: number) {
  const seg = (pts: number[], colour: number, w: number) => {
    g.poly(pts, false).stroke({ width: w + 5, color: INK, cap: 'round', join: 'round' });
    g.poly(pts, false).stroke({ width: w, color: colour, cap: 'round', join: 'round' });
  };
  const hipY = -56 + 22 * p;
  const hipX = 8 * p;
  const sh = { x: hipX + 18 * p, y: hipY - 38 + 6 * p };
  seg([hipX, hipY, -14 - 6 * p, -26 + 6 * p, -10, 0], 0x2a2f55, 9);
  seg([sh.x, sh.y, sh.x + 16, sh.y + 14, sh.x + 30, sh.y + 2], 0x9a7f20, 7);
  g.moveTo(hipX, hipY).lineTo(sh.x, sh.y).stroke({ width: 22, color: INK, cap: 'round' });
  g.moveTo(hipX, hipY).lineTo(sh.x, sh.y).stroke({ width: 16, color: 0xe8d040, cap: 'round' });
  seg([hipX, hipY, 14 + 4 * p, -24 + 6 * p, 12, 0], 0x3a4170, 9);
  g.roundRect(-20, -5, 22, 10, 4).fill(0xc9b43a).stroke({ width: 3, color: INK });
  g.roundRect(4, -5, 22, 10, 4).fill(WALK_YELLOW).stroke({ width: 3, color: INK });
  const hx = sh.x - 6;
  const hy = sh.y - 15;
  g.circle(hx, hy, 12).fill(0xf0c8a0).stroke({ width: 3.5, color: INK });
  g.moveTo(hx - 12, hy - 5).lineTo(hx + 12, hy - 3).stroke({ width: 5, color: 0xffffff });
  // Narrowed eyes, locked on the Wraith.
  g.moveTo(hx + 3, hy + 1).lineTo(hx + 9, hy).stroke({ width: 2.5, color: INK, cap: 'round' });
  seg([sh.x, sh.y, sh.x + 18, sh.y + 12, sh.x + 32, sh.y - 2], WALK_YELLOW, 7);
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
 * wobble is a phase that makes its tail wave. A grab's wind-up takes reach
 * below 0, arms pulled in tight. eyeOpen scales how wide its eyes stare
 * (eyeOpenOf: wider the faster you run).
 */
export function drawWraith(g: Graphics, reach: number, armLength: number, wobble: number, caught = false, eyeOpen = 1) {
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
    const open = caught ? 0.6 : eyeOpen;
    g.ellipse(x, eyeY, 13 + 2 * (open - 1), 10 * open).fill(INK);
    g.ellipse(x, eyeY, 7, 5 * open).fill(GLOW);
    // A pupil that shrinks to a pinpoint as the eyes widen: alarm.
    g.circle(x + 2, eyeY, Math.max(1.2, 3.4 - 1.4 * (open - 0.7))).fill(INK);
  }
  g.moveTo(-30, -30)
    .quadraticCurveTo(0, caught ? -46 : -20, 30, -30)
    .stroke({ width: 5, color: INK, cap: 'round' });
  // Arms: from each armrest, reaching right and wavering, ending in a square cushion hand.
  const r = Math.max(-0.4, Math.min(1, reach));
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

/** The Wraith's outline filled in one colour, for the kick's impact frames. Same origin and size as drawWraith. */
export function drawWraithShape(g: Graphics, colour: number) {
  g.moveTo(-104, 4)
    .lineTo(-100, -92)
    .quadraticCurveTo(-60, -112, 0, -96)
    .quadraticCurveTo(60, -112, 100, -92)
    .lineTo(104, 4)
    .closePath()
    .fill(colour);
  g.roundRect(-96, -10, 192, 34, 14).fill(colour);
  for (const x of [-118, 98]) g.roundRect(x, -44, 22, 70, 11).fill(colour);
  g.moveTo(-90, 20);
  for (let i = 0; i <= 6; i++) g.quadraticCurveTo(-90 + i * 30 + 15, 76 + (i % 2) * 10, -90 + i * 30 + 30, 20);
  g.closePath().fill(colour);
}

const BONE = 0xf4f8ff;
const BONE_GLOW = 0x5aa0ff;
const CRACK = 0x0a1030;

/** A beam from a to b, `w` wide, with the x-ray's blue halo under it when `glow` is set. */
function beam(g: Graphics, ax: number, ay: number, bx: number, by: number, w: number, colour: number, glow: boolean) {
  if (glow) g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: w + 9, color: BONE_GLOW, alpha: 0.35, cap: 'round' });
  g.moveTo(ax, ay).lineTo(bx, by).stroke({ width: w, color: colour, cap: 'butt' });
}

/** A jagged crack running from (x, y) along the unit direction (dx, dy) for `len`, zig-zagging across the beam. */
function crack(g: Graphics, x: number, y: number, dx: number, dy: number, len: number, colour: number, seed: number) {
  if (len <= 1) return;
  const n = Math.max(2, Math.round(len / 7));
  const nx = -dy;
  const ny = dx;
  g.moveTo(x, y);
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * len;
    const off = (((i * 7 + seed * 13) % 5) - 2) * 1.3;
    g.lineTo(x + dx * t + nx * off, y + dy * t + ny * off);
  }
  g.stroke({ width: 2.2, color: colour, cap: 'round', join: 'miter' });
}

/**
 * Wooden slivers bursting from (x, y): `n` of them flung by `p` (0 to 1)
 * along headings fixed by `seed`, so a held frame draws the same slivers.
 * up is -1 to fling them upward, 1 downward.
 */
function splinters(g: Graphics, x: number, y: number, n: number, p: number, colour: number, seed: number, up = -1) {
  for (let i = 0; i < n; i++) {
    const a = up * Math.PI * (0.15 + 0.7 * (((i * 37 + seed * 11) % 100) / 100));
    const d = (14 + ((i * 53 + seed) % 30)) * p;
    const cx = x + Math.cos(a) * d;
    const cy = y + Math.sin(a) * d + 30 * p * p;
    const r = a + p * (3 + i);
    const l = 6 + (i % 3) * 3;
    g.poly([cx + Math.cos(r) * l, cy + Math.sin(r) * l, cx - Math.sin(r) * 1.6, cy + Math.cos(r) * 1.6, cx - Math.cos(r) * l, cy - Math.sin(r) * l]).fill(colour);
  }
}

/** The point (x, y) turned by `rot` about (px, py). */
const turned = (px: number, py: number, rot: number, x: number, y: number) => {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c] as const;
};

/**
 * The couch's inner frame, its "bones": the backrest's top beam and stiles,
 * the long spine rail under the seat, the armrest posts, four stubby legs
 * and the springs. breaks (0 to 3) is how many have gone: the backrest beam
 * cracks, the spine rail snaps in two, the legs splinter. p (0 to 1) is how
 * far the newest break has run; earlier ones are drawn finished. colour is
 * the wood's (white like bones in the x-ray, the tint in an impact frame);
 * glow adds the x-ray's blue halo. Same origin and size as drawWraith.
 */
export function drawCouchBones(g: Graphics, breaks: number, p: number, colour = BONE, glow = true) {
  const done = (i: number) => (breaks > i ? (breaks === i + 1 ? p : 1) : 0);
  const crackColour = glow ? CRACK : 0x000000;
  // Springs first, under the wood: two zig-zag rows across the seat and four coils up the backrest.
  for (const y of [-2, 10]) {
    g.moveTo(-90, y);
    for (let i = 1; i <= 18; i++) g.lineTo(-90 + i * 10, y + (i % 2 ? -5 : 5));
    g.stroke({ width: 2.5, color: colour, alpha: 0.85, join: 'miter' });
  }
  for (const x of [-60, -20, 20, 60]) {
    for (let k = 0; k < 7; k++) g.ellipse(x, -72 + k * 9, 8, 3.5).stroke({ width: 2, color: colour, alpha: 0.75 });
  }

  // Backrest: stiles, then the top beam, cracked at its middle on the first beat.
  for (const x of [-98, 0, 98]) beam(g, x, -86, x, 14, 7, colour, glow);
  const b0 = done(0);
  if (b0 > 0) {
    const sag = 9 * b0;
    beam(g, -98, -86, -9, -86 + sag, 11, colour, glow);
    beam(g, -7, -86 + sag, 98, -86, 11, colour, glow);
    crack(g, -8, -86 + sag, -1, 0, 85 * b0, crackColour, 1);
    crack(g, -8, -86 + sag, 1, 0, 95 * b0, crackColour, 2);
    crack(g, -8, -91 + sag, 0.2, 1, 12 * b0, crackColour, 3);
    if (breaks === 1) splinters(g, -8, -86 + sag, 9, b0, colour, 1);
  } else beam(g, -98, -86, 98, -86, 11, colour, glow);

  // Armrest posts.
  for (const x of [-108, 108]) {
    beam(g, x, -40, x, 20, 8, colour, glow);
    beam(g, x - 10, -40, x + 10, -40, 6, colour, glow);
  }

  // The spine rail: snaps in two on the second beat, each half dropping at the break.
  const b1 = done(1);
  if (b1 > 0) {
    const rot = 0.17 * b1;
    const [lx, ly] = turned(-112, 20, rot, 3, 20);
    const [rx, ry] = turned(112, 20, -rot, 9, 20);
    beam(g, -112, 20, lx, ly, 13, colour, glow);
    beam(g, rx, ry, 112, 20, 13, colour, glow);
    // Jagged ends where it tore.
    g.poly([lx, ly - 6, lx + 6, ly - 2, lx + 1, ly + 1, lx + 7, ly + 5, lx, ly + 6]).fill(colour);
    g.poly([rx, ry - 6, rx - 5, ry - 3, rx - 1, ry, rx - 6, ry + 4, rx, ry + 6]).fill(colour);
    crack(g, lx, ly, -Math.cos(rot), -Math.sin(rot), 100 * b1, crackColour, 4);
    crack(g, rx, ry, Math.cos(rot), -Math.sin(rot), 90 * b1, crackColour, 5);
    if (breaks === 2) splinters(g, 6, 22, 12, b1, colour, 2);
  } else beam(g, -112, 20, 112, 20, 13, colour, glow);

  // Legs: on the third beat each splinters at its middle, the bottom half kicked out.
  const b2 = done(2);
  for (const [i, x] of [-100, -34, 34, 100].entries()) {
    const out = x < 0 ? -1 : 1;
    if (b2 > 0) {
      beam(g, x, 27, x, 38, 9, colour, glow);
      g.poly([x - 4.5, 38, x - 2, 42, x, 38.5, x + 2.5, 43, x + 4.5, 38]).fill(colour);
      const lx = x + out * 26 * b2;
      const ly = 46 + 22 * b2;
      const rot = out * 1.4 * b2;
      const [ax, ay] = turned(lx, ly, rot, lx, ly - 6);
      const [bx, by] = turned(lx, ly, rot, lx, ly + 7);
      beam(g, ax, ay, bx, by, 8, colour, glow);
      crack(g, x, 38, 0, -1, 10 * b2, crackColour, 6 + i);
      if (breaks === 3) splinters(g, x, 40, 6, b2, colour, 3 + i, 1);
    } else beam(g, x, 27, x, 50, 9, colour, glow);
  }
}

/**
 * The couch as the x-ray shows it: cushions, backrest, armrests and tail gone
 * see-through, outlined in pale blue, and the frame inside glowing white like
 * bones, breaking as drawCouchBones says. Same origin and size as drawWraith.
 */
export function drawCouchXray(g: Graphics, breaks: number, p: number, wobble: number) {
  const skin = { color: 0x9fd0ff, alpha: 0.5, width: 3 };
  const glass = { color: 0x6fa8ff, alpha: 0.09 };
  g.moveTo(-90, 20);
  for (let i = 0; i <= 6; i++) {
    const x = -90 + i * 30;
    g.quadraticCurveTo(x + 15, 70 + Math.sin(wobble + i) * 12 + (i % 2) * 14, x + 30, 20);
  }
  g.closePath().fill(glass).stroke({ ...skin, alpha: 0.3 });
  g.moveTo(-104, 4).lineTo(-100, -92).quadraticCurveTo(-60, -112, 0, -96).quadraticCurveTo(60, -112, 100, -92).lineTo(104, 4).closePath().fill(glass).stroke(skin);
  g.roundRect(-96, -10, 94, 34, 14).fill(glass).stroke(skin);
  g.roundRect(2, -10, 94, 34, 14).fill(glass).stroke(skin);
  for (const x of [-118, 98]) g.roundRect(x, -44, 22, 70, 11).fill(glass).stroke(skin);
  drawCouchBones(g, breaks, p);
  // Its eyes still glow through, staring.
  for (const x of [-26, 26]) g.ellipse(x, -66, 9, 9).stroke({ width: 2.5, color: GLOW, alpha: 0.9 });
}

/**
 * The beaten Wraith folded round the kick: its two halves swung up about the
 * middle of the backrest, where the foot went in, by `fold` radians, eyes
 * shut tight. Same origin and size as drawWraith.
 */
export function drawFoldedWraith(g: Graphics, fold: number) {
  for (const side of [-1, 1]) {
    g.save();
    // Pixi's transform calls also move what came before them, so the steps run in reverse: this turns the half about (0, -40).
    g.translateTransform(0, 40).rotateTransform(-side * fold).translateTransform(0, -40);
    g.moveTo(0, 4)
      .lineTo(0, -96)
      .quadraticCurveTo(side * 60, -112, side * 100, -92)
      .lineTo(side * 104, 4)
      .closePath()
      .fill(WRAITH)
      .stroke({ width: 5, color: INK, join: 'round' });
    g.roundRect(side < 0 ? -96 : 2, -10, 94, 34, 14).fill(CUSHION).stroke({ width: 4, color: INK });
    g.roundRect(side < 0 ? -118 : 98, -44, 22, 70, 11).fill(WRAITH).stroke({ width: 4, color: INK });
    // Eyes squeezed shut: a cross each.
    const ex = side * 30;
    g.moveTo(ex - 9, -73).lineTo(ex + 9, -61).moveTo(ex - 9, -61).lineTo(ex + 9, -73).stroke({ width: 5, color: INK, cap: 'round' });
    g.restore();
  }
}

/** A loose coil spring for the burst: five loops, about 26 long at scale 1. */
export function drawSpring(g: Graphics, scale: number) {
  for (let k = 0; k < 5; k++) g.ellipse(0, (k - 2) * 5 * scale, 7 * scale, 3 * scale).stroke({ width: 2 * scale, color: 0xd8dde8 });
}
