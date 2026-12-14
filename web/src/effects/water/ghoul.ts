import type { Graphics } from 'pixi.js';
import type { FighterDef, Mood } from '../fight/fighter.ts';
import type { Circle } from './rules.ts';

/**
 * The Drought Ghoul: the thirst you ignore, as a parched clay husk with long
 * dry arms, hollow yellow eyes and a cracked skin. Drawn here in code from
 * plain shapes; it is nobody from an existing story. Its soaked skin is a
 * second drawing the cannon fades in over the dry one as the pressure builds.
 */

const INK = 0x1a0d05;
const CLAY = 0xb98a4e;
const CLAY_LIGHT = 0xd3a66a;
const LIMB = 0x5a3a1c;
const CRACK = 0x3a2410;
const EYE = 0xffd23f;
const WET = 0x5d8fbf;
const WET_LIGHT = 0x9fd0f5;
const WET_LIMB = 0x22476b;

const W = 220;
const H = 300;
const CX = 110;
const BODY = { x: 110, y: 150, rx: 52, ry: 70 };
const HEAD = { x: 116, y: 58, r: 32 };

/** Cracks across the belly, as offsets from the body's centre. */
const CRACKS: readonly (readonly number[])[] = [
  [-22, -44, -9, -11, -24, 22],
  [20, -33, 7, 0, 22, 33],
  [-33, 11, -11, 33, -26, 55],
  [11, 22, 29, 48, 13, 59],
  [0, -60, 4, -33, -7, -13],
];

function limbs(g: Graphics, colour: number) {
  // Each limb is a thick ink stroke with a thinner coloured one on top: an outlined, bony limb.
  const paths = (h: Graphics) =>
    h
      .moveTo(92, 200)
      .lineTo(72, 250)
      .lineTo(84, 294)
      .moveTo(128, 200)
      .lineTo(150, 250)
      .lineTo(138, 294)
      .moveTo(68, 112)
      .quadraticCurveTo(20, 160, 40, 236)
      .moveTo(152, 112)
      .quadraticCurveTo(200, 160, 180, 236);
  paths(g).stroke({ width: 16, color: INK, cap: 'round', join: 'round' });
  paths(g).stroke({ width: 9, color: colour, cap: 'round', join: 'round' });
  // Three-clawed hands and feet.
  for (const [x, y, s] of [
    [40, 236, 1],
    [180, 236, 1],
    [84, 294, 0.8],
    [138, 294, 0.8],
  ] as const) {
    for (const a of [-0.5, 0, 0.5]) {
      g.moveTo(x, y)
        .lineTo(x + Math.sin(a) * 16 * s, y + Math.cos(a) * 16 * s)
        .stroke({ width: 5, color: INK, cap: 'round' });
    }
  }
}

function dry(g: Graphics, mood: Mood) {
  limbs(g, LIMB);
  g.ellipse(BODY.x, BODY.y, BODY.rx, BODY.ry).fill(CLAY).stroke({ width: 4, color: INK });
  g.ellipse(BODY.x - 16, BODY.y - 22, 20, 30).fill({ color: CLAY_LIGHT, alpha: 0.6 });
  for (const c of CRACKS) {
    g.moveTo(BODY.x + c[0]!, BODY.y + c[1]!)
      .lineTo(BODY.x + c[2]!, BODY.y + c[3]!)
      .lineTo(BODY.x + c[4]!, BODY.y + c[5]!)
      .stroke({ width: 2.5, color: CRACK, join: 'round' });
  }
  g.circle(HEAD.x, HEAD.y, HEAD.r).fill(CLAY).stroke({ width: 4, color: INK });
  g.moveTo(HEAD.x - 20, HEAD.y - 20).lineTo(HEAD.x - 10, HEAD.y - 12).lineTo(HEAD.x - 14, HEAD.y - 2).stroke({ width: 2, color: CRACK });
  if (mood === 'idle') {
    // Hollow sockets with glowing pinprick eyes.
    for (const ex of [HEAD.x - 12, HEAD.x + 13]) {
      g.ellipse(ex, HEAD.y - 6, 9, 7).fill(INK);
      g.circle(ex, HEAD.y - 6, 5).fill({ color: EYE, alpha: 0.35 });
      g.circle(ex, HEAD.y - 6, 3).fill(EYE);
    }
    // A jagged, parched grin.
    g.moveTo(HEAD.x - 14, HEAD.y + 14);
    for (let i = 1; i <= 6; i++) g.lineTo(HEAD.x - 14 + i * 5, HEAD.y + 14 + (i % 2 ? 5 : 0));
    g.stroke({ width: 3, color: INK, join: 'miter' });
  } else {
    // Hit: eyes squeezed shut, mouth gaping.
    for (const ex of [HEAD.x - 12, HEAD.x + 13]) {
      g.moveTo(ex - 7, HEAD.y - 10).lineTo(ex + 6, HEAD.y - 6).lineTo(ex - 7, HEAD.y - 2).stroke({ width: 3.5, color: INK, join: 'round' });
    }
    g.ellipse(HEAD.x + 1, HEAD.y + 16, 9, 7).fill(INK);
  }
}

function soaked(g: Graphics) {
  limbs(g, WET_LIMB);
  g.ellipse(BODY.x, BODY.y, BODY.rx, BODY.ry).fill(WET).stroke({ width: 4, color: INK });
  g.ellipse(BODY.x - 18, BODY.y - 26, 14, 24).fill({ color: WET_LIGHT, alpha: 0.7 });
  g.ellipse(BODY.x - 22, BODY.y - 36, 5, 9).fill({ color: 0xffffff, alpha: 0.8 });
  g.circle(HEAD.x, HEAD.y, HEAD.r).fill(WET).stroke({ width: 4, color: INK });
  g.ellipse(HEAD.x - 12, HEAD.y - 18, 8, 5).fill({ color: 0xffffff, alpha: 0.7 });
  // Bulging eyes and a gurgling, wavy mouth.
  for (const ex of [HEAD.x - 12, HEAD.x + 13]) {
    g.ellipse(ex, HEAD.y - 5, 10, 9).fill(EYE).stroke({ width: 3, color: INK });
    g.circle(ex + 1, HEAD.y - 4, 2.5).fill(INK);
  }
  g.moveTo(HEAD.x - 14, HEAD.y + 18);
  for (let i = 1; i <= 7; i++) g.lineTo(HEAD.x - 14 + i * 4.3, HEAD.y + 18 + Math.sin(i * 1.6) * 3);
  g.stroke({ width: 3, color: INK });
  // Drips running down the belly.
  for (const [x, y] of [
    [92, 176],
    [128, 192],
    [112, 206],
  ] as const) {
    g.moveTo(x, y - 12).quadraticCurveTo(x + 5, y, x, y + 5).quadraticCurveTo(x - 5, y, x, y - 12).fill(WET_LIGHT);
  }
}

export const DROUGHT_GHOUL: FighterDef = {
  name: 'The Drought Ghoul',
  width: W,
  height: H,
  draw: dry,
  zones: {
    head: { x: HEAD.x, y: HEAD.y, r: HEAD.r },
    body: { x: BODY.x - BODY.rx, y: BODY.y - BODY.ry, w: BODY.rx * 2, h: BODY.ry * 2 },
    legs: { x: 70, y: 200, w: 80, h: 100 },
  },
  taunts: ['So… dry…', 'Skip the water', 'Thirsty yet?'],
  winLine: 'Still parched',
};

export const drawSoaked = soaked;

/** What the stream can hit, in the drawing's units: belly and head. */
export const GHOUL_TARGETS: readonly Circle[] = [
  { x: BODY.x, y: BODY.y, r: BODY.rx + 6 },
  { x: HEAD.x, y: HEAD.y, r: HEAD.r },
];
