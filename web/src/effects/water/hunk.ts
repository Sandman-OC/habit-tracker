import type { Graphics } from 'pixi.js';
import { lerp } from '../kit.ts';

/**
 * Hydro Hunk's drawings, made in code from plain shapes: the beach man in
 * board shorts, the people who gather round him and the water bottle. Nobody
 * from an existing story.
 *
 * The man is drawn in a 260 x 360 box with his feet at the bottom centre. His
 * muscle, 0 to 1, sets every width: 0 is the skinny drawing, 1 the huge one;
 * the game bakes one drawing per size stage and pose and swells it in
 * between on a bending mesh. Passing an `ink` colour draws the same outline
 * in that one colour, as an impact frame's silhouette.
 */

export const HUNK_W = 260;
export const HUNK_H = 360;
const CX = 130;

export type HunkPose = 'ready' | 'chug' | 'flex' | 'cheeks' | 'blast' | 'thumbs';

const INK = 0x2a1a10;
const SKIN = 0xe3a26f;
const SKIN_SHADE = 0xc98352;
const SKIN_LIGHT = 0xf3c294;
const HAIR = 0x3a2412;
const SHORTS = 0xff5a5f;
const SHORTS_DARK = 0xc7333c;
const FLOWER = 0xfff3b0;

/** Widths for a muscle from 0 (skinny) to 1 (huge). */
function build(m: number) {
  return {
    shoulder: lerp(30, 84, m),
    waist: lerp(19, 40, m),
    hip: lerp(22, 42, m),
    neck: lerp(6, 21, m),
    upper: lerp(6, 17, m),
    fore: lerp(5, 13, m),
    bicep: lerp(0, 15, m),
    leg: lerp(8, 22, m),
    head: lerp(22, 20, m),
  };
}

const HEAD_Y = 98;
const SHOULDER_Y = 142;
const WAIST_Y = 236;
const SHORTS_BOTTOM = 292;

/** Where his hands are in a pose, drawing units: [left, right]. The right hand holds the bottle when he chugs. */
export function handsIn(pose: HunkPose, m: number): [{ x: number; y: number }, { x: number; y: number }] {
  const b = build(m);
  const S = b.shoulder;
  switch (pose) {
    case 'ready':
      return [
        { x: CX - 24 - 6 * m, y: 38 },
        { x: CX + 24 + 6 * m, y: 38 },
      ];
    case 'chug':
      return [
        { x: CX - b.waist - 10, y: 238 },
        { x: CX + 14, y: HEAD_Y + 12 },
      ];
    case 'flex':
      return [
        { x: CX - S - 30, y: 92 },
        { x: CX + S + 30, y: 92 },
      ];
    case 'cheeks':
      return [
        { x: CX - b.waist + 2, y: 214 },
        { x: CX + b.waist - 2, y: 214 },
      ];
    case 'blast':
      return [
        { x: CX - S - 46, y: 214 },
        { x: CX + S + 46, y: 214 },
      ];
    case 'thumbs':
      return [
        { x: CX - b.waist - 12, y: 250 },
        { x: CX + S + 18, y: 96 },
      ];
  }
}

function elbowsIn(pose: HunkPose, m: number): [{ x: number; y: number }, { x: number; y: number }] {
  const b = build(m);
  const S = b.shoulder;
  switch (pose) {
    case 'ready':
      return [
        { x: CX - S - 18, y: 88 },
        { x: CX + S + 18, y: 88 },
      ];
    case 'chug':
      return [
        { x: CX - S - 20, y: 196 },
        { x: CX + S + 14, y: 168 },
      ];
    case 'flex':
      return [
        { x: CX - S - 34, y: SHOULDER_Y + 4 },
        { x: CX + S + 34, y: SHOULDER_Y + 4 },
      ];
    case 'cheeks':
      return [
        { x: CX - S - 18, y: 198 },
        { x: CX + S + 18, y: 198 },
      ];
    case 'blast':
      return [
        { x: CX - S - 26, y: 182 },
        { x: CX + S + 26, y: 182 },
      ];
    case 'thumbs':
      return [
        { x: CX - S - 8, y: 200 },
        { x: CX + S + 26, y: 146 },
      ];
  }
}

/** His mouth in the drawing: the jet comes out here. */
export const MOUTH = { x: CX, y: HEAD_Y + 12 };
/** The middle of his belly, where it gurgles. */
export const BELLY = { x: CX, y: 210 };
/** The middle of his head, where his cheeks balloon. */
export const HEAD = { x: CX, y: HEAD_Y };

/** Draws the man. `ink` draws the outline alone in that one colour. */
export function drawHunk(g: Graphics, m: number, pose: HunkPose, ink?: number) {
  const b = build(m);
  const solid = ink !== undefined;
  const skin = ink ?? SKIN;
  const line = ink ?? INK;
  const [lh, rh] = handsIn(pose, m);
  const [le, re] = elbowsIn(pose, m);
  const shoulders = [
    { x: CX - b.shoulder + b.upper * 0.6, y: SHOULDER_Y + 4 },
    { x: CX + b.shoulder - b.upper * 0.6, y: SHOULDER_Y + 4 },
  ];

  // Legs: thick outlined strokes from the shorts to the feet, calves swelling with muscle.
  for (const side of [-1, 1]) {
    const hx = CX + side * b.hip * 0.5;
    const fx = CX + side * (b.hip * 0.55 + 4);
    g.moveTo(hx, SHORTS_BOTTOM - 10).lineTo(fx, 348).stroke({ width: b.leg + 5, color: line, cap: 'round' });
    g.moveTo(hx, SHORTS_BOTTOM - 10).lineTo(fx, 348).stroke({ width: b.leg, color: skin, cap: 'round' });
    if (m > 0.2) g.ellipse(fx - side * 1, 322, b.leg * 0.62, 16).fill(skin).stroke({ width: solid ? 0 : 2.5, color: line });
    g.ellipse(fx + side * 6, 354, 12 + 4 * m, 6).fill(solid ? ink : 0x8a5a36).stroke({ width: solid ? 0 : 2.5, color: line });
  }

  // Arms behind the torso where they hang down; over it otherwise. Drawn as limb strokes with bulges.
  const arm = (s: { x: number; y: number }, e: { x: number; y: number }, h: { x: number; y: number }, side: number) => {
    g.moveTo(s.x, s.y).lineTo(e.x, e.y).lineTo(h.x, h.y).stroke({ width: b.upper * 2 + 5, color: line, cap: 'round', join: 'round' });
    g.moveTo(s.x, s.y).lineTo(e.x, e.y).lineTo(h.x, h.y).stroke({ width: b.upper * 2, color: skin, cap: 'round', join: 'round' });
    if (b.bicep > 1) {
      // The biceps: a ball on the upper arm on the side away from the body, bigger in a flex.
      const mx = (s.x + e.x) / 2;
      const my = (s.y + e.y) / 2;
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * side;
      const ny = (dx / len) * side;
      const out = pose === 'flex' ? -1 : 1;
      const r = b.bicep * (pose === 'flex' ? 1.25 : 0.85);
      g.circle(mx + nx * out * b.upper * 0.5, my + ny * out * b.upper * 0.5 - (pose === 'flex' ? r * 0.4 : 0), r).fill(skin).stroke({ width: solid ? 0 : 2.5, color: line });
      g.circle(e.x + (h.x - e.x) * 0.3, e.y + (h.y - e.y) * 0.3, b.fore * 0.9).fill(skin);
    }
    // A fist or open hand.
    g.circle(h.x, h.y, 7 + 4 * m).fill(skin).stroke({ width: solid ? 0 : 2.5, color: line });
    if (!solid && pose === 'thumbs' && side === 1) {
      g.roundRect(h.x - 3, h.y - 18 - 4 * m, 6 + 2 * m, 14 + 2 * m, 3).fill(skin).stroke({ width: 2.5, color: line });
    }
  };

  // Torso: a V from the shoulders to the waist, wider at the top the stronger he is.
  const S = b.shoulder;
  const Wst = b.waist;
  g.moveTo(CX - S, SHOULDER_Y)
    .quadraticCurveTo(CX - S - 4 * m, SHOULDER_Y + 40, CX - Wst, WAIST_Y)
    .lineTo(CX + Wst, WAIST_Y)
    .quadraticCurveTo(CX + S + 4 * m, SHOULDER_Y + 40, CX + S, SHOULDER_Y)
    .quadraticCurveTo(CX, SHOULDER_Y - 10 - 10 * m, CX - S, SHOULDER_Y)
    .closePath()
    .fill(skin)
    .stroke({ width: solid ? 0 : 3.5, color: line, join: 'round' });
  // Shoulder caps: round delts that grow with muscle.
  for (const side of [-1, 1]) g.circle(CX + side * (S - b.upper * 0.4), SHOULDER_Y + 6, b.upper * 1.1 + 4 * m).fill(skin).stroke({ width: solid ? 0 : 3, color: line });

  if (!solid) {
    g.ellipse(CX - S * 0.35, SHOULDER_Y + 26, S * 0.3, 14).fill({ color: SKIN_LIGHT, alpha: 0.6 });
    if (m > 0.15) {
      // Pecs.
      for (const side of [-1, 1]) {
        g.moveTo(CX, SHOULDER_Y + 12)
          .quadraticCurveTo(CX + side * S * 0.55, SHOULDER_Y + 50 + 6 * m, CX + side * S * 0.85, SHOULDER_Y + 18)
          .stroke({ width: 2.5, color: SKIN_SHADE });
      }
    } else {
      // Skinny: ribs showing.
      for (let i = 0; i < 3; i++) {
        for (const side of [-1, 1]) {
          g.moveTo(CX + side * 4, SHOULDER_Y + 30 + i * 12).quadraticCurveTo(CX + side * 14, SHOULDER_Y + 26 + i * 12, CX + side * 20, SHOULDER_Y + 34 + i * 12).stroke({ width: 1.8, color: SKIN_SHADE });
        }
      }
    }
    if (m > 0.4) {
      // Abs: a six-pack under the pecs.
      g.moveTo(CX, SHOULDER_Y + 58).lineTo(CX, WAIST_Y - 6).stroke({ width: 2, color: SKIN_SHADE });
      for (let i = 0; i < 3; i++) {
        const y = SHOULDER_Y + 66 + i * 14;
        g.moveTo(CX - Wst * 0.6, y).quadraticCurveTo(CX, y + 4, CX + Wst * 0.6, y).stroke({ width: 2, color: SKIN_SHADE });
      }
    }
    g.circle(CX, WAIST_Y - 12, 2).fill(SKIN_SHADE);
  }

  // Board shorts with a waistband and flowers.
  const hip = b.hip + 4;
  g.moveTo(CX - Wst - 2, WAIST_Y - 4)
    .lineTo(CX + Wst + 2, WAIST_Y - 4)
    .lineTo(CX + hip + 4, SHORTS_BOTTOM)
    .lineTo(CX + 3, SHORTS_BOTTOM)
    .lineTo(CX, WAIST_Y + 24)
    .lineTo(CX - 3, SHORTS_BOTTOM)
    .lineTo(CX - hip - 4, SHORTS_BOTTOM)
    .closePath()
    .fill(ink ?? SHORTS)
    .stroke({ width: solid ? 0 : 3, color: line, join: 'round' });
  if (!solid) {
    g.rect(CX - Wst - 2, WAIST_Y - 4, (Wst + 2) * 2, 7).fill(SHORTS_DARK);
    for (const [fx, fy] of [
      [-0.55, 0.45],
      [0.6, 0.3],
      [0.35, 0.8],
      [-0.3, 0.85],
    ] as const) {
      const x = CX + fx * hip;
      const y = WAIST_Y + 8 + fy * (SHORTS_BOTTOM - WAIST_Y - 14);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        g.circle(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 3).fill(FLOWER);
      }
      g.circle(x, y, 2.4).fill(0xffa52e);
    }
  }

  // Arms in front of the torso.
  arm(shoulders[0]!, le, lh, -1);
  arm(shoulders[1]!, re, rh, 1);

  // Neck and head.
  g.rect(CX - b.neck, HEAD_Y + 12, b.neck * 2, SHOULDER_Y - HEAD_Y - 8).fill(skin);
  if (!solid && m > 0.5) {
    // Traps: slopes from the neck to the shoulders.
    for (const side of [-1, 1]) g.poly([CX + side * b.neck, HEAD_Y + 22, CX + side * (b.neck + 26 * m), SHOULDER_Y - 2, CX + side * b.neck, SHOULDER_Y]).fill(skin);
  }
  const r = b.head;
  const cheeks = pose === 'cheeks' || pose === 'blast';
  g.ellipse(CX, HEAD_Y, r, r * 1.08).fill(skin).stroke({ width: solid ? 0 : 3.5, color: line });
  if (m > 0.55) g.roundRect(CX - r * 0.85, HEAD_Y + 2, r * 1.7, r * 0.95, r * 0.4).fill(skin).stroke({ width: solid ? 0 : 3, color: line });
  if (cheeks) for (const side of [-1, 1]) g.circle(CX + side * r * 0.85, HEAD_Y + 8, r * 0.62).fill(skin).stroke({ width: solid ? 0 : 3, color: line });
  // Spiky hair.
  g.poly([CX - r, HEAD_Y - 4, CX - r * 0.8, HEAD_Y - r * 1.25, CX - r * 0.3, HEAD_Y - r * 0.95, CX, HEAD_Y - r * 1.45, CX + r * 0.35, HEAD_Y - r * 1.0, CX + r * 0.85, HEAD_Y - r * 1.3, CX + r, HEAD_Y - 2, CX + r * 0.6, HEAD_Y - r * 0.6, CX - r * 0.6, HEAD_Y - r * 0.6]).fill(ink ?? HAIR);
  if (solid) return;

  // Face.
  for (const side of [-1, 1]) g.ellipse(CX + side * (r + 1), HEAD_Y + 2, 4, 6).fill(skin).stroke({ width: 2, color: line });
  const eyeY = HEAD_Y - 2;
  if (pose === 'chug') {
    // Eyes squeezed shut, the bottle at his lips.
    for (const side of [-1, 1]) g.moveTo(CX + side * 4, eyeY).quadraticCurveTo(CX + side * 8, eyeY - 4, CX + side * 13, eyeY).stroke({ width: 2.5, color: line });
    g.circle(CX + 2, HEAD_Y + 13, 4).fill(0x5a1e1e);
  } else if (cheeks) {
    // Bulging eyes over puffed cheeks.
    for (const side of [-1, 1]) {
      g.circle(CX + side * 8, eyeY - 2, 6).fill(0xffffff).stroke({ width: 2, color: line });
      g.circle(CX + side * 8, eyeY - 2, 2).fill(line);
    }
    if (pose === 'cheeks') g.ellipse(CX, HEAD_Y + 15, 5, 2.5).fill(0x5a1e1e);
    else g.ellipse(CX, HEAD_Y + 14, 9, 8).fill(0x3a0f12).stroke({ width: 2, color: line });
  } else {
    for (const side of [-1, 1]) {
      g.ellipse(CX + side * 8, eyeY, 2.6, 3.4).fill(line);
      g.moveTo(CX + side * 4, eyeY - 7 + (pose === 'flex' ? 2 : 0)).lineTo(CX + side * 13, eyeY - 9).stroke({ width: 2.5, color: HAIR, cap: 'round' });
    }
    if (pose === 'flex' || pose === 'thumbs') {
      // A big grin with teeth.
      g.moveTo(CX - 9, HEAD_Y + 10).quadraticCurveTo(CX, HEAD_Y + 22, CX + 9, HEAD_Y + 10).closePath().fill(0xffffff).stroke({ width: 2, color: line });
    } else {
      g.moveTo(CX - 6, HEAD_Y + 12).quadraticCurveTo(CX, HEAD_Y + 17, CX + 6, HEAD_Y + 12).stroke({ width: 2.5, color: line, cap: 'round' });
    }
  }
}

/** A person on the beach: how they look. */
export interface Look {
  skin: number;
  hair: number;
  suit: number;
  woman: boolean;
  longHair: boolean;
}

export const LOOKS: readonly Look[] = [
  { skin: 0xf1c27d, hair: 0x2b1b0e, suit: 0x2fb8ff, woman: true, longHair: true },
  { skin: 0x8d5524, hair: 0x111111, suit: 0xffd23f, woman: false, longHair: false },
  { skin: 0xffdbac, hair: 0xd9a441, suit: 0xff6fae, woman: true, longHair: true },
  { skin: 0xc68642, hair: 0x2b1b0e, suit: 0x3ddc84, woman: false, longHair: false },
  { skin: 0xe0ac69, hair: 0x6b3a1e, suit: 0xb084ff, woman: true, longHair: false },
  { skin: 0xffe0bd, hair: 0xa0522d, suit: 0xff8c42, woman: false, longHair: false },
  { skin: 0x6b4423, hair: 0x111111, suit: 0xff4d6d, woman: true, longHair: true },
  { skin: 0xf3c9a0, hair: 0x222222, suit: 0x1e90ff, woman: false, longHair: false },
  { skin: 0xd8a47f, hair: 0x4a2c17, suit: 0x00c2a8, woman: true, longHair: true },
  { skin: 0xa86f4c, hair: 0x1a1a1a, suit: 0xf4a261, woman: false, longHair: false },
];

export type PersonPose = 'cheer' | 'phone' | 'stand';

export const PERSON_H = 150;

/**
 * A person, 80 x 150 with feet at (0, 0) and the body above (y negative), so
 * the game can spin them about their feet as they tumble. `ink` draws the
 * outline in one colour.
 */
export function drawPerson(g: Graphics, look: Look, pose: PersonPose, ink?: number) {
  const solid = ink !== undefined;
  const line = ink ?? INK;
  const skin = ink ?? look.skin;
  const headY = -128;
  // Long hair behind the head.
  if (look.longHair) g.roundRect(-14, headY - 12, 28, 40, 10).fill(ink ?? look.hair);
  // Legs.
  for (const side of [-1, 1]) {
    g.moveTo(side * 6, -62).lineTo(side * 9, -4).stroke({ width: 11, color: line, cap: 'round' });
    g.moveTo(side * 6, -62).lineTo(side * 9, -4).stroke({ width: 7, color: skin, cap: 'round' });
  }
  // Arms by pose.
  const arms: [number, number, number, number][] =
    pose === 'cheer'
      ? [
          [-14, -100, -26, -146],
          [14, -100, 26, -146],
        ]
      : pose === 'phone'
        ? [
            [-14, -100, -18, -64],
            [14, -100, 14, -142],
          ]
        : [
            [-14, -100, -20, -62],
            [14, -100, 20, -62],
          ];
  for (const [x0, y0, x1, y1] of arms) {
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 10, color: line, cap: 'round' });
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 6, color: skin, cap: 'round' });
  }
  // Body: a swimsuit for a woman, bare chest and trunks for a man.
  g.roundRect(-15, -108, 30, 52, 10).fill(skin).stroke({ width: solid ? 0 : 2.5, color: line });
  if (!solid) {
    if (look.woman) g.roundRect(-14, -96, 28, 38, 8).fill(look.suit);
    else g.rect(-15, -72, 30, 16).fill(look.suit);
  }
  // Head.
  g.circle(0, headY, 14).fill(skin).stroke({ width: solid ? 0 : 2.5, color: line });
  g.moveTo(-14, headY - 2)
    .quadraticCurveTo(0, headY - 24, 14, headY - 2)
    .quadraticCurveTo(0, headY - 10, -14, headY - 2)
    .fill(ink ?? look.hair);
  if (pose === 'phone') {
    g.roundRect(8, -160, 12, 20, 3).fill(ink ?? 0x222831).stroke({ width: solid ? 0 : 2, color: line });
  }
  if (solid) return;
  for (const side of [-1, 1]) g.circle(side * 5, headY, 1.8).fill(line);
  // An open, cheering mouth.
  g.ellipse(0, headY + 7, 3.5, pose === 'stand' ? 1.5 : 3).fill(0x5a1e1e);
}

/** The bottle, 18 x 44 about its middle. `crumple` 0 to 1 squeezes it; `water` 0 to 1 is how full it is. */
export function drawBottle(g: Graphics, crumple = 0, water = 1, ink?: number) {
  const w = 9 * (1 - crumple * 0.45);
  const pinch = 1 - crumple * 0.6;
  const pts = [-w, -12, -w * pinch, 2, -w, 16, -w * 0.9, 20, w * 0.9, 20, w, 16, w * pinch, 2, w, -12, w * 0.45, -16, w * 0.45, -20, -w * 0.45, -20, -w * 0.45, -16];
  if (crumple > 0.3) {
    // Creases: the sides zigzag in.
    pts.splice(4, 0, -w * 0.6, 8);
    pts.splice(pts.length - 6, 0, w * 0.6, -4);
  }
  if (ink !== undefined) {
    g.poly(pts).fill(ink);
    return;
  }
  g.poly(pts).fill({ color: 0xdff6ff, alpha: 0.85 }).stroke({ width: 2, color: 0x2a6f9a, join: 'round' });
  if (water > 0) {
    const top = lerp(18, -12, water);
    g.rect(-w * 0.8, top, w * 1.6, 18 - top).fill({ color: 0x4fc3ff, alpha: 0.7 });
  }
  g.rect(-w * 0.85, -4, w * 1.7, 8).fill(0x1e88e5);
  g.rect(-5, -26, 10, 7).fill(0x1565c0).stroke({ width: 1.5, color: 0x0b3a6b });
  g.rect(-w * 0.55, -10, 2.5, 22).fill({ color: 0xffffff, alpha: 0.8 });
}
