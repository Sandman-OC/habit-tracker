import type { Graphics } from 'pixi.js';
import type { JunkKind } from './rules.ts';

/**
 * The diet habit's drawings, in the plan's phone units around the origin,
 * shared by Clean Plate and Craving Cutter: the white plate, chopsticks,
 * the three junk foods and the Craving.
 */

export const DIET_AMBER = 0xffb020;
const BUN = 0xe39a3b;
const BUN_DARK = 0xb8691f;
const SESAME = 0xfff1c9;
const PATTY = 0x6b3a1e;
const LETTUCE = 0x7ed957;
const CHEESE = 0xffd23f;
const OUTLINE = 0x2a1606;

/** A white plate seen from a little above: rim, well and a soft shadow, 120 units across. */
export function drawPlate(g: Graphics): Graphics {
  g.ellipse(0, 10, 64, 20).fill({ color: 0x000000, alpha: 0.28 });
  g.ellipse(0, 0, 60, 22).fill(0xf6f8fb).stroke({ width: 2, color: 0xc9d2de });
  g.ellipse(0, 1, 40, 13).fill(0xe7ecf3).stroke({ width: 1.5, color: 0xd3dae5 });
  g.ellipse(-22, -9, 16, 3).fill({ color: 0xffffff, alpha: 0.9 });
  return g;
}

/** One chopstick, 110 units long from its thick end at the origin along +x. */
export function drawChopstick(g: Graphics): Graphics {
  g.poly([0, -3.4, 110, -1.4, 110, 1.4, 0, 3.4]).fill(0x3a1d10).stroke({ width: 1, color: 0x120803 });
  g.rect(0, -3.4, 22, 6.8).fill(DIET_AMBER);
  return g;
}

function burger(g: Graphics) {
  g.moveTo(-26, -2).quadraticCurveTo(-26, -24, 0, -25).quadraticCurveTo(26, -24, 26, -2).closePath().fill(BUN).stroke({ width: 2, color: OUTLINE });
  for (const [x, y] of [
    [-12, -15],
    [0, -19],
    [11, -14],
    [-4, -9],
    [15, -7],
  ] as const)
    g.ellipse(x, y, 2.2, 1.2).fill(SESAME);
  g.poly([-27, -2, -18, 3, -9, -2, 0, 3, 9, -2, 18, 3, 27, -2, 27, 2, -27, 2]).fill(LETTUCE);
  g.poly([-24, 2, 24, 2, 14, 7, 6, 3, -24, 6]).fill(CHEESE);
  g.roundRect(-26, 3, 52, 9, 4).fill(PATTY).stroke({ width: 2, color: OUTLINE });
  g.roundRect(-25, 12, 50, 10, 5).fill(BUN_DARK).stroke({ width: 2, color: OUTLINE });
}

function fries(g: Graphics) {
  for (const [x, lean, h] of [
    [-12, -0.18, 30],
    [-5, -0.06, 36],
    [2, 0.04, 33],
    [9, 0.14, 35],
    [15, 0.24, 28],
  ] as const) {
    const top = -8 - h;
    g.poly([x - 3, -6, x + 3, -6, x + 3 + lean * h, top, x - 3 + lean * h, top]).fill(0xffd34d).stroke({ width: 1.5, color: 0xa87400 });
  }
  g.poly([-20, -10, 20, -10, 15, 24, -15, 24]).fill(0xe5302b).stroke({ width: 2, color: OUTLINE });
  g.circle(0, 7, 7).fill(0xffd23f);
  g.circle(0, 7, 3).fill(0xe5302b);
}

function doughnut(g: Graphics) {
  g.circle(0, 0, 25).fill(0xd99a52).stroke({ width: 2, color: OUTLINE });
  g.moveTo(-22, -4)
    .bezierCurveTo(-24, -26, 24, -26, 22, -4)
    .bezierCurveTo(24, 10, 14, 6, 10, 14)
    .bezierCurveTo(2, 18, -6, 10, -12, 16)
    .bezierCurveTo(-22, 16, -20, 6, -22, -4)
    .fill(0xff6fae);
  g.circle(0, 0, 8).fill(0x1b0f05).stroke({ width: 2, color: OUTLINE });
  const sprinkles = [0x7fdcff, 0xfff27a, 0xffffff, 0x8cff8c, 0xc79bff];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const r = 15 + (i % 2) * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.8 - 2;
    g.moveTo(x - 2.2, y - 1).lineTo(x + 2.2, y + 1).stroke({ width: 2.2, color: sprinkles[i % sprinkles.length]!, cap: 'round' });
  }
}

/**
 * A junk food's outline in one colour, for an impact frame's silhouette:
 * the same shapes as drawJunk without their inner detail.
 */
export function drawJunkInk(g: Graphics, kind: JunkKind, colour: number): Graphics {
  if (kind === 'burger') {
    g.moveTo(-27, 2).quadraticCurveTo(-27, -25, 0, -26).quadraticCurveTo(27, -25, 27, 2).closePath().fill(colour);
    g.roundRect(-27, 0, 54, 23, 6).fill(colour);
  } else if (kind === 'fries') {
    for (const [x, lean, h] of [
      [-12, -0.18, 30],
      [-5, -0.06, 36],
      [2, 0.04, 33],
      [9, 0.14, 35],
      [15, 0.24, 28],
    ] as const) {
      const top = -8 - h;
      g.poly([x - 4, -6, x + 4, -6, x + 4 + lean * h, top - 1, x - 4 + lean * h, top - 1]).fill(colour);
    }
    g.poly([-21, -11, 21, -11, 16, 25, -16, 25]).fill(colour);
  } else {
    g.circle(0, 0, 26).fill(colour);
  }
  return g;
}

/** A junk food about 55 units across, centred on the origin. */
export function drawJunk(g: Graphics, kind: JunkKind): Graphics {
  if (kind === 'burger') burger(g);
  else if (kind === 'fries') fries(g);
  else doughnut(g);
  return g;
}

/** The Craving's outline in one colour, for an impact frame's silhouette: body, horns, arms, hands and tail. */
export function drawCravingInk(g: Graphics, colour: number): Graphics {
  g.moveTo(58, 20).quadraticCurveTo(96, 30, 92, -6).stroke({ width: 8, color: colour, cap: 'round' });
  g.poly([86, -4, 100, -16, 96, 2]).fill(colour);
  g.moveTo(-62, 6).quadraticCurveTo(-88, -6, -84, -30).stroke({ width: 12, color: colour, cap: 'round' });
  g.moveTo(62, 6).quadraticCurveTo(86, 14, 90, -14).stroke({ width: 12, color: colour, cap: 'round' });
  g.circle(-84, -32, 9).fill(colour);
  g.circle(90, -16, 9).fill(colour);
  g.poly([-40, -52, -52, -86, -24, -60]).fill(colour);
  g.poly([40, -52, 52, -86, 24, -60]).fill(colour);
  g.moveTo(-72, -6).quadraticCurveTo(-72, -74, 0, -76).quadraticCurveTo(72, -74, 72, -6).closePath().fill(colour);
  g.poly([-77, -8, 77, -8, 70, 12]).fill(colour);
  g.moveTo(-68, -8).lineTo(68, -8).lineTo(68, 12).quadraticCurveTo(70, 42, 42, 44).lineTo(-42, 44).quadraticCurveTo(-70, 42, -68, 12).closePath().fill(colour);
  return g;
}

/** A dizzy eye: white, with a dark spiral where the pupil was. */
function dizzyEye(g: Graphics, x: number, y: number) {
  g.ellipse(x, y, 12, 10).fill(0xffffff).stroke({ width: 2, color: OUTLINE });
  g.moveTo(x, y);
  for (let i = 1; i <= 24; i++) {
    const a = i * 0.55;
    const r = i * 0.36;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85);
  }
  g.stroke({ width: 1.8, color: 0x1b0f05, cap: 'round' });
}

/**
 * The Craving, a grinning burger-bun imp about 150 units wide: horns and
 * glaring eyes on the top bun, a wide toothy grin where the patty would be,
 * stubby arms, a pointed tail. The origin is its middle. Dizzy, its eyes are
 * spirals under raised brows, as it reels before FINISH HIM.
 */
export function drawCraving(g: Graphics, dizzy = false): Graphics {
  // Tail and arms first, behind the body.
  g.moveTo(58, 20).quadraticCurveTo(96, 30, 92, -6).stroke({ width: 6, color: BUN_DARK, cap: 'round' });
  g.poly([86, -4, 100, -16, 96, 2]).fill(BUN_DARK);
  g.moveTo(-62, 6).quadraticCurveTo(-88, -6, -84, -30).stroke({ width: 10, color: BUN, cap: 'round' });
  g.moveTo(62, 6).quadraticCurveTo(86, 14, 90, -14).stroke({ width: 10, color: BUN, cap: 'round' });
  g.circle(-84, -32, 8).fill(BUN).stroke({ width: 2, color: OUTLINE });
  g.circle(90, -16, 8).fill(BUN).stroke({ width: 2, color: OUTLINE });
  // Horns.
  g.poly([-40, -52, -52, -86, -24, -60]).fill(0xd9302b).stroke({ width: 2, color: OUTLINE });
  g.poly([40, -52, 52, -86, 24, -60]).fill(0xd9302b).stroke({ width: 2, color: OUTLINE });
  // Top bun.
  g.moveTo(-70, -6).quadraticCurveTo(-70, -72, 0, -74).quadraticCurveTo(70, -72, 70, -6).closePath().fill(BUN).stroke({ width: 3, color: OUTLINE });
  g.moveTo(-58, -40).quadraticCurveTo(-46, -62, -18, -66).stroke({ width: 5, color: 0xffc27a, cap: 'round' });
  for (const [x, y] of [
    [-30, -56],
    [8, -64],
    [34, -54],
    [-50, -30],
    [52, -32],
  ] as const)
    g.ellipse(x, y, 4, 2).fill(SESAME);
  if (dizzy) {
    dizzyEye(g, -24, -34);
    dizzyEye(g, 24, -34);
    g.poly([-38, -54, -12, -52, -12, -48, -38, -50]).fill(OUTLINE);
    g.poly([38, -54, 12, -52, 12, -48, 38, -50]).fill(OUTLINE);
  } else {
    // Eyes: glaring, with brows slanted in.
    g.ellipse(-24, -34, 12, 10).fill(0xffffff).stroke({ width: 2, color: OUTLINE });
    g.ellipse(24, -34, 12, 10).fill(0xffffff).stroke({ width: 2, color: OUTLINE });
    g.circle(-20, -32, 5).fill(0x1b0f05);
    g.circle(20, -32, 5).fill(0x1b0f05);
    g.poly([-40, -50, -10, -40, -10, -44, -38, -56]).fill(OUTLINE);
    g.poly([40, -50, 10, -40, 10, -44, 38, -56]).fill(OUTLINE);
  }
  // Bottom bun, under the jaw so the grin bites into it.
  g.moveTo(-66, 10).lineTo(66, 10).quadraticCurveTo(68, 40, 42, 42).lineTo(-42, 42).quadraticCurveTo(-68, 40, -66, 10).fill(BUN_DARK).stroke({ width: 3, color: OUTLINE });
  // The grin: a dark mouth between the buns, a row of teeth, lettuce frill at its edges.
  g.poly([-70, -6, -76, 0, -64, 6, -52, 0, 52, 0, 64, 6, 76, 0, 70, -6]).fill(LETTUCE);
  g.moveTo(-60, -2).quadraticCurveTo(0, 46, 60, -2).closePath().fill(0x3b0a0a).stroke({ width: 3, color: OUTLINE });
  for (let i = 0; i < 8; i++) {
    const x = -50 + i * 14.3;
    g.poly([x, -1, x + 12, -1, x + 6, 9]).fill(0xffffff);
  }
  g.ellipse(0, 14, 14, 5).fill(0xd9302b);
  return g;
}
