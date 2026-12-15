import type { Graphics } from 'pixi.js';
import type { Ingredient } from './rules.ts';

/**
 * Kitchen Rush's drawings: the five ingredient characters, the little chef,
 * the meal box, a bin, a heart and a tick. Each draws into a Graphics the
 * caller positions. A character stands with its feet at (0, 0) and is about
 * 2s tall, so the caller can squash and stretch it from the floor up.
 */

const INK = 0x2b1a12;
const BLUSH = 0xff8fa3;

/** A colour a character shows in the box and on its puff. */
export const INGREDIENT_COLOUR: Record<Ingredient, number> = {
  rice: 0xfffdf4,
  veggies: 0x4fb848,
  mince: 0xa0522d,
  chicken: 0xe0a040,
  tofu: 0xf6ecc8,
};

export const INGREDIENT_NAME: Record<Ingredient, string> = {
  rice: 'RICE',
  veggies: 'VEGGIES',
  mince: 'MINCE',
  chicken: 'CHICKEN',
  tofu: 'TOFU',
};

export interface Look {
  /** 0 eyes open, 1 shut. */
  blink: number;
  /** A happy squint, while it hops into the box. */
  joy?: boolean;
  /** Dizzy after bonking off the rim. */
  dizzy?: boolean;
}

/** Eyes, mouth and rosy cheeks centred at (x, y) on a face `s` across. */
function face(g: Graphics, x: number, y: number, s: number, look: Look, mood: 'smile' | 'cheeky' | 'sleepy' | 'grin') {
  const ex = s * 0.2;
  const er = s * 0.075;
  for (const side of [-1, 1]) {
    const cx = x + side * ex;
    if (look.dizzy) {
      g.moveTo(cx - er, y - er).lineTo(cx + er, y + er).moveTo(cx + er, y - er).lineTo(cx - er, y + er).stroke({ width: Math.max(1.5, s * 0.04), color: INK, cap: 'round' });
    } else if (look.joy || (mood === 'cheeky' && side === 1)) {
      // A happy squint, or the drumstick's wink: an upturned arc.
      g.moveTo(cx - er * 1.2, y + er * 0.3).quadraticCurveTo(cx, y - er * 1.4, cx + er * 1.2, y + er * 0.3).stroke({ width: Math.max(1.5, s * 0.045), color: INK, cap: 'round' });
    } else if (mood === 'sleepy' || look.blink > 0.5) {
      // Shut: a sleepy downturned arc.
      g.moveTo(cx - er * 1.2, y).quadraticCurveTo(cx, y + er * 1.2, cx + er * 1.2, y).stroke({ width: Math.max(1.5, s * 0.045), color: INK, cap: 'round' });
    } else {
      g.ellipse(cx, y, er, er * (1 - look.blink)).fill(INK);
      g.circle(cx + er * 0.35, y - er * 0.4, er * 0.35).fill(0xffffff);
    }
    g.ellipse(x + side * s * 0.34, y + s * 0.13, s * 0.09, s * 0.055).fill({ color: BLUSH, alpha: 0.75 });
  }
  const my = y + s * 0.14;
  if (look.dizzy) {
    g.ellipse(x, my + s * 0.02, s * 0.05, s * 0.04).stroke({ width: Math.max(1.5, s * 0.04), color: INK });
  } else if (mood === 'sleepy') {
    g.ellipse(x, my, s * 0.045, s * 0.055).fill(INK);
  } else if (mood === 'grin' || look.joy) {
    g.moveTo(x - s * 0.11, my - s * 0.02).quadraticCurveTo(x, my + s * 0.16, x + s * 0.11, my - s * 0.02).closePath().fill(INK);
    g.ellipse(x, my + s * 0.06, s * 0.05, s * 0.025).fill(0xff6f7f);
  } else {
    g.moveTo(x - s * 0.08, my).quadraticCurveTo(x, my + s * 0.09, x + s * 0.08, my).stroke({ width: Math.max(1.5, s * 0.045), color: INK, cap: 'round' });
    if (mood === 'cheeky') g.ellipse(x + s * 0.03, my + s * 0.06, s * 0.04, s * 0.05).fill(0xff6f7f).stroke({ width: 1, color: INK });
  }
}

function riceBall(g: Graphics, s: number, look: Look) {
  // A soft triangle of rice with a nori band, built from three overlapping circles and a fill between them.
  const pts = [0, -s * 1.95, s * 0.95, -s * 0.15, -s * 0.95, -s * 0.15];
  g.roundShape(
    [
      { x: pts[0]!, y: pts[1]!, radius: s * 0.45 },
      { x: pts[2]!, y: pts[3]!, radius: s * 0.35 },
      { x: pts[4]!, y: pts[5]!, radius: s * 0.35 },
    ],
    s * 0.4,
  )
    .fill(INGREDIENT_COLOUR.rice)
    .stroke({ width: 2.5, color: INK });
  for (const [x, y] of [
    [-0.3, -1.3],
    [0.25, -1.45],
    [0.4, -0.95],
    [-0.5, -0.75],
  ] as const)
    g.ellipse(s * x, s * y, s * 0.05, s * 0.03).fill({ color: 0xd9d2bd, alpha: 0.8 });
  g.roundRect(-s * 0.34, -s * 0.62, s * 0.68, s * 0.55, s * 0.06).fill(0x1f3d2b).stroke({ width: 2, color: INK });
  face(g, 0, -s * 1.02, s * 1.2, look, 'smile');
}

function veggies(g: Graphics, s: number, look: Look) {
  // A little carrot leaning on the broccoli's left.
  g.poly([-s * 0.95, -s * 1.15, -s * 0.55, -s * 1.2, -s * 0.62, -s * 0.05]).fill(0xff8a1f).stroke({ width: 2, color: INK, join: 'round' });
  for (const a of [-0.5, 0, 0.5]) g.moveTo(-s * 0.75, -s * 1.17).lineTo(-s * 0.75 + Math.sin(a) * s * 0.3, -s * 1.5).stroke({ width: 3, color: 0x3a9a3a, cap: 'round' });
  // Broccoli: a pale stem under a clump of florets.
  g.roundRect(-s * 0.22, -s * 0.85, s * 0.44, s * 0.85, s * 0.12).fill(0x9ed36a).stroke({ width: 2, color: INK });
  for (const [x, y, r] of [
    [-0.45, -1.15, 0.42],
    [0.45, -1.15, 0.42],
    [0, -1.55, 0.48],
    [0, -1.05, 0.48],
  ] as const)
    g.circle(s * x, s * y, s * r).fill(INGREDIENT_COLOUR.veggies).stroke({ width: 2, color: INK });
  // Cover the inner outlines so the clump reads as one crown.
  g.circle(0, -s * 1.25, s * 0.5).fill(INGREDIENT_COLOUR.veggies);
  for (const [x, y] of [
    [-0.55, -1.35],
    [0.5, -1.45],
    [-0.15, -1.75],
    [0.25, -1.75],
  ] as const)
    g.circle(s * x, s * y, s * 0.06).fill({ color: 0x2f8a2f, alpha: 0.8 });
  face(g, 0, -s * 1.2, s * 1.1, look, 'grin');
}

function minceBall(g: Graphics, s: number, look: Look) {
  g.circle(0, -s * 0.92, s * 0.92).fill(INGREDIENT_COLOUR.mince).stroke({ width: 2.5, color: INK });
  // Crumbly texture: darker and lighter flecks.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996;
    const r = s * 0.7 * Math.sqrt((i + 0.5) / 14);
    const x = Math.cos(a) * r;
    const y = -s * 0.92 + Math.sin(a) * r;
    if (Math.abs(x) < s * 0.45 && y > -s * 1.25 && y < -s * 0.6) continue;
    g.circle(x, y, s * 0.07).fill({ color: i % 2 ? 0x7a3a1c : 0xc4744a, alpha: 0.9 });
  }
  face(g, 0, -s * 0.98, s * 1.15, look, 'smile');
}

function drumstick(g: Graphics, s: number, look: Look) {
  // The bone sticks out down and to the right, with two knobs.
  g.moveTo(s * 0.2, -s * 0.55).lineTo(s * 0.75, -s * 0.12).stroke({ width: s * 0.26, color: 0xfff6e6, cap: 'round' });
  g.circle(s * 0.78, -s * 0.24, s * 0.16).fill(0xfff6e6).stroke({ width: 2, color: INK });
  g.circle(s * 0.9, -s * 0.05, s * 0.16).fill(0xfff6e6).stroke({ width: 2, color: INK });
  // The meat: a plump golden teardrop.
  g.ellipse(-s * 0.08, -s * 1.08, s * 0.82, s * 0.88).fill(INGREDIENT_COLOUR.chicken).stroke({ width: 2.5, color: INK });
  g.ellipse(-s * 0.35, -s * 1.45, s * 0.22, s * 0.12).fill({ color: 0xffe0a0, alpha: 0.8 });
  face(g, -s * 0.08, -s * 1.08, s * 1.15, look, 'cheeky');
}

function tofuCube(g: Graphics, s: number, look: Look) {
  const w = s * 1.7;
  const h = s * 1.45;
  // A lighter top face for depth.
  g.poly([-w / 2, -h, -w / 2 + s * 0.25, -h - s * 0.28, w / 2 + s * 0.25, -h - s * 0.28, w / 2, -h])
    .fill(0xfffbe8)
    .stroke({ width: 2, color: INK, join: 'round' });
  g.poly([w / 2, -h, w / 2 + s * 0.25, -h - s * 0.28, w / 2 + s * 0.25, -s * 0.28, w / 2, 0])
    .fill(0xe6d8a8)
    .stroke({ width: 2, color: INK, join: 'round' });
  g.roundRect(-w / 2, -h, w, h, s * 0.12).fill(INGREDIENT_COLOUR.tofu).stroke({ width: 2.5, color: INK });
  face(g, 0, -h * 0.55, s * 1.2, look, look.joy || look.dizzy ? 'smile' : 'sleepy');
}

const DRAW: Record<Ingredient, (g: Graphics, s: number, look: Look) => void> = {
  rice: riceBall,
  veggies,
  mince: minceBall,
  chicken: drumstick,
  tofu: tofuCube,
};

/** One ingredient character, feet at (0, 0), about 2s tall. */
export const drawIngredient = (g: Graphics, ing: Ingredient, s: number, look: Look = { blink: 0 }) => DRAW[ing](g, s, look);

/** A wooden bowl `w` wide with its rim at (0, 0); drawn over a character's feet. */
export function drawBin(g: Graphics, w: number, tint: number) {
  const h = w * 0.36;
  g.moveTo(-w / 2, 0)
    .quadraticCurveTo(-w * 0.46, h, -w * 0.25, h)
    .lineTo(w * 0.25, h)
    .quadraticCurveTo(w * 0.46, h, w / 2, 0)
    .closePath()
    .fill(0xc98a4b)
    .stroke({ width: 2.5, color: INK });
  g.ellipse(0, 0, w / 2, w * 0.07).fill(0x8a5528).stroke({ width: 2.5, color: INK });
  g.moveTo(-w * 0.36, h * 0.45).lineTo(w * 0.36, h * 0.45).stroke({ width: 4, color: tint, alpha: 0.9 });
}

export type ChefPose = 'idle' | 'cheer' | 'shrug';

/**
 * The little chef from the waist up, head centred at (0, 0), head radius r:
 * a round face, a tall white hat, rosy cheeks and a tiny moustache.
 * `t` in seconds drives the cheer's waving arms.
 */
export function drawChef(g: Graphics, r: number, pose: ChefPose, t: number, blink: number) {
  const skin = 0xffd2b0;
  const coatTop = r * 0.95;
  // Arms behind the coat's edges, by pose.
  const arm = (side: number, ex: number, ey: number, hx: number, hy: number) => {
    g.moveTo(side * r * 0.95, coatTop + r * 0.45)
      .quadraticCurveTo(side * r * ex, r * ey, side * r * hx, r * hy)
      .stroke({ width: r * 0.36, color: 0xffffff, cap: 'round' });
    g.moveTo(side * r * 0.95, coatTop + r * 0.45)
      .quadraticCurveTo(side * r * ex, r * ey, side * r * hx, r * hy)
      .stroke({ width: 2, color: INK, alpha: 0.35 });
    g.circle(side * r * hx, r * hy, r * 0.2).fill(skin).stroke({ width: 2, color: INK });
  };
  if (pose === 'cheer') {
    const wave = Math.sin(t * 18) * 0.25;
    arm(-1, 1.7, 0.4, 1.55 + wave, -0.9);
    arm(1, 1.7, 0.4, 1.55 - wave, -0.9);
  } else if (pose === 'shrug') {
    arm(-1, 1.6, 1.7, 1.9, 0.95);
    arm(1, 1.6, 1.7, 1.9, 0.95);
  } else {
    arm(-1, 1.35, 2.0, 0.75, 2.35);
    arm(1, 1.35, 2.0, 0.75, 2.35);
  }
  // The coat: double-breasted, with two rows of buttons.
  g.roundRect(-r * 1.05, coatTop, r * 2.1, r * 2.2, r * 0.45).fill(0xffffff).stroke({ width: 2.5, color: INK });
  g.poly([-r * 0.35, coatTop, 0, coatTop + r * 0.45, r * 0.35, coatTop]).fill(0xff5f6d);
  for (const y of [0.75, 1.15, 1.55]) for (const x of [-0.3, 0.3]) g.circle(r * x, coatTop + r * y, r * 0.06).fill(0x9aa3ad);
  // Head.
  g.circle(0, 0, r).fill(skin).stroke({ width: 2.5, color: INK });
  // The tall hat: a band and three puffs.
  g.roundRect(-r * 0.75, -r * 1.25, r * 1.5, r * 0.5, r * 0.1).fill(0xffffff).stroke({ width: 2.5, color: INK });
  for (const [x, y, rr] of [
    [-0.45, -1.55, 0.48],
    [0.45, -1.55, 0.48],
    [0, -1.95, 0.6],
  ] as const)
    g.circle(r * x, r * y, r * rr).fill(0xffffff).stroke({ width: 2.5, color: INK });
  g.circle(0, -r * 1.6, r * 0.5).fill(0xffffff);
  g.rect(-r * 0.73, -r * 1.3, r * 1.46, r * 0.2).fill(0xffffff);
  // Face: eyes, cheeks, moustache, mouth by pose.
  for (const side of [-1, 1]) {
    const ex = side * r * 0.36;
    const ey = -r * 0.12;
    if (pose === 'cheer') {
      g.moveTo(ex - r * 0.12, ey + r * 0.04).quadraticCurveTo(ex, ey - r * 0.16, ex + r * 0.12, ey + r * 0.04).stroke({ width: 3, color: INK, cap: 'round' });
    } else {
      g.ellipse(ex, ey, r * 0.08, r * 0.1 * (1 - blink) + 0.5).fill(INK);
      if (blink < 0.5) g.circle(ex + r * 0.03, ey - r * 0.04, r * 0.03).fill(0xffffff);
    }
    if (pose === 'shrug') g.moveTo(ex - side * r * 0.14, ey - r * 0.28).lineTo(ex + side * r * 0.12, ey - r * 0.2).stroke({ width: 3, color: INK, cap: 'round' });
    g.ellipse(side * r * 0.6, r * 0.2, r * 0.17, r * 0.11).fill({ color: BLUSH, alpha: 0.85 });
    g.moveTo(0, r * 0.22).quadraticCurveTo(side * r * 0.25, r * 0.12, side * r * 0.36, r * 0.3).stroke({ width: r * 0.1, color: 0x6b3b1f, cap: 'round' });
  }
  g.circle(0, r * 0.12, r * 0.1).fill(0xffb08a);
  if (pose === 'cheer') {
    g.moveTo(-r * 0.22, r * 0.38).quadraticCurveTo(0, r * 0.8, r * 0.22, r * 0.38).closePath().fill(INK);
  } else if (pose === 'shrug') {
    g.moveTo(-r * 0.15, r * 0.5).lineTo(r * 0.15, r * 0.45).stroke({ width: 3, color: INK, cap: 'round' });
  } else {
    g.moveTo(-r * 0.14, r * 0.42).quadraticCurveTo(0, r * 0.55, r * 0.14, r * 0.42).stroke({ width: 3, color: INK, cap: 'round' });
  }
}

/** The meal box's height for a box `w` wide. */
export const bentoHeight = (w: number) => w * 0.42;

/**
 * The meal box `w` wide, bottom edge at (0, 0). Its contents are drawn
 * behind it by the caller, so they peek over the rim.
 */
export function drawBento(g: Graphics, w: number) {
  const h = bentoHeight(w);
  g.roundRect(-w / 2, -h, w, h, w * 0.08).fill(0xff7b54).stroke({ width: 3, color: INK });
  g.roundRect(-w / 2 + 6, -h + 6, w - 12, h * 0.22, 4).fill({ color: 0xffffff, alpha: 0.25 });
  drawHeart(g, 0, -h * 0.42, h * 0.2, 0xffffff, 0.9);
}

/**
 * The box's lid for a box `w` wide whose bottom edge is at (0, 0). `lid`
 * runs from 0 (held up above, tilted open) to 1 (slammed flat on the box).
 */
export function drawBentoLid(g: Graphics, w: number, lid: number) {
  const h = bentoHeight(w);
  const lh = h * 0.24;
  const lift = (1 - lid) * h * 0.75;
  const tilt = (1 - lid) * -0.22;
  const cy = -h - lh / 2 - lift;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const hw = w / 2 + 5;
  const at = (x: number, y: number) => [x * c - y * s, cy + x * s + y * c] as const;
  g.poly([at(-hw, -lh / 2), at(hw, -lh / 2), at(hw, lh / 2), at(-hw, lh / 2)].flat()).fill(0xff9f7a).stroke({ width: 3, color: INK });
  const [kx, ky] = at(0, -lh / 2);
  g.roundRect(kx - w * 0.08, ky - lh * 0.45, w * 0.16, lh * 0.5, 4).fill(0xff7b54).stroke({ width: 2.5, color: INK });
}

/** A heart centred at (x, y), `r` across half its width. */
export function drawHeart(g: Graphics, x: number, y: number, r: number, colour: number, alpha = 1) {
  g.moveTo(x, y + r * 0.95)
    .bezierCurveTo(x - r * 1.6, y - r * 0.1, x - r * 0.9, y - r * 1.3, x, y - r * 0.45)
    .bezierCurveTo(x + r * 0.9, y - r * 1.3, x + r * 1.6, y - r * 0.1, x, y + r * 0.95)
    .closePath()
    .fill({ color: colour, alpha });
}

/** A green tick in a white circle at (x, y), `r` its radius. */
export function drawTick(g: Graphics, x: number, y: number, r: number, alpha = 1) {
  g.circle(x, y, r).fill({ color: 0x2fb84f, alpha }).stroke({ width: 2, color: 0xffffff, alpha });
  g.moveTo(x - r * 0.5, y + r * 0.02)
    .lineTo(x - r * 0.12, y + r * 0.42)
    .lineTo(x + r * 0.55, y - r * 0.4)
    .stroke({ width: Math.max(2, r * 0.28), color: 0xffffff, cap: 'round', join: 'round', alpha });
}
