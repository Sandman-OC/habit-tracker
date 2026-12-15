import { Graphics } from 'pixi.js';

/**
 * The drawings Sparkle Sweep and Scrub Down share: the four-point sparkle,
 * the broom, the sponge, the Dust Tyrant and its faces, the junk it wears
 * as armour, and the cleaner bottle with the scorch its spray leaves.
 * All in plain shapes, in the Tyrant's own units: its heap is about 220 tall
 * and stands on (0, 0).
 */

export const SPARKLE_WHITE = 0xffffff;
export const SHINE_BLUE = 0xcfe9ff;
export const GOLD = 0xffcc33;

/** A four-point sparkle centred on (x, y), r from centre to tip. */
export function sparkle(g: Graphics, x: number, y: number, r: number) {
  const w = r * 0.22;
  g.poly([x, y - r, x + w, y - w, x + r, y, x + w, y + w, x, y + r, x - w, y + w, x - r, y, x - w, y - w]);
}

/** A broom lying along +x, bristles at the origin: a straw fan, a band and a long handle. */
export function drawBroom(g: Graphics, len: number) {
  const head = len * 0.32;
  g.moveTo(head * 0.85, 0)
    .lineTo(len, 0)
    .stroke({ width: len * 0.045, color: 0x9a6a3a, cap: 'round' });
  g.poly([head, -len * 0.05, head, len * 0.05, 0, len * 0.16, 0, -len * 0.16]).fill(0xf2cf63).stroke({ width: 2, color: 0x6b4a1a });
  for (let i = -3; i <= 3; i++) g.moveTo(head * 0.9, i * len * 0.012).lineTo(0, i * len * 0.045).stroke({ width: 1.5, color: 0xb88f2a, alpha: 0.8 });
  g.rect(head * 0.82, -len * 0.06, head * 0.16, len * 0.12).fill(0xc8102e);
}

/** A sponge centred on the origin: yellow foam with a green scouring top. */
export function drawSponge(g: Graphics, s: number) {
  g.roundRect(-s, -s * 0.62, s * 2, s * 1.24, s * 0.3).fill(0xffd84a).stroke({ width: 2, color: 0x6b4a1a });
  g.roundRect(-s, -s * 0.62, s * 2, s * 0.42, s * 0.2).fill(0x3fbf5a).stroke({ width: 2, color: 0x1d5a2a });
  for (let i = 0; i < 5; i++) g.circle(-s * 0.6 + i * s * 0.3, s * 0.18 + (i % 2) * s * 0.18, s * 0.07).fill({ color: 0xb08a20, alpha: 0.6 });
}

/** The Tyrant's outline, clockwise from its bottom left, in its own units. */
export const TYRANT_OUTLINE: readonly number[] = [-120, 0, -128, -40, -108, -86, -86, -120, -52, -150, -14, -170, 24, -166, 62, -146, 96, -114, 118, -74, 126, -32, 120, 0];
const DUST = 0x6d6259;
const INK = 0x1a1410;
const SLUDGE = 0x9a9a92;

/**
 * The Tyrant's faces: its jagged grin; the howl, the grin torn open with its
 * eyes screwed shut; the shriek, the howl stretched wider with its eyes
 * bulging; and the gurgle, slack and drooping as it gives out.
 */
export type TyrantFace = 'grin' | 'howl' | 'shriek' | 'gurgle';

/** The heap under the junk: a lumpy mound of dust with a face and, unless `crown` is false, a crown. */
export function drawTyrant(g: Graphics, face: TyrantFace = 'grin', crown = true) {
  const pts = TYRANT_OUTLINE;
  g.poly([...pts]).fill(DUST).stroke({ width: 4, color: 0x2b241f });
  // Fluff along the outline.
  for (let i = 0; i < pts.length - 2; i += 2) g.circle(pts[i]!, pts[i + 1]!, 10 + (i % 3) * 4).fill(DUST);
  g.ellipse(-20, -60, 70, 40).fill({ color: 0x5a5049, alpha: 0.7 });
  if (face === 'grin') faceGrin(g);
  else if (face === 'gurgle') faceGurgle(g);
  else faceHowl(g, face === 'shriek');
  if (crown) drawCrown(g);
}

function faceGrin(g: Graphics) {
  // Eyes and brows.
  g.poly([-52, -104, -14, -96, -18, -84, -50, -90]).fill(0xffe14a).stroke({ width: 3, color: INK });
  g.poly([52, -104, 14, -96, 18, -84, 50, -90]).fill(0xffe14a).stroke({ width: 3, color: INK });
  g.circle(-26, -92, 4).fill(INK);
  g.circle(26, -92, 4).fill(INK);
  g.moveTo(-58, -116).lineTo(-12, -104).stroke({ width: 7, color: INK, cap: 'round' });
  g.moveTo(58, -116).lineTo(12, -104).stroke({ width: 7, color: INK, cap: 'round' });
  // A jagged grin.
  g.poly([-40, -62, -26, -52, -14, -62, 0, -50, 14, -62, 26, -52, 40, -62, 30, -40, -30, -40]).fill(INK);
  g.poly([-26, -52, -20, -44, -14, -60]).fill(0xf4efe6);
  g.poly([14, -60, 20, -44, 26, -52]).fill(0xf4efe6);
}

function faceHowl(g: Graphics, shriek: boolean) {
  for (const s of [-1, 1]) {
    if (shriek) {
      // Eyes bulging wide with pin-prick pupils, brows thrown up.
      g.ellipse(s * 30, -100, 17, 15).fill(0xfff4a8).stroke({ width: 3, color: INK });
      g.circle(s * 28, -98, 2.5).fill(INK);
      g.moveTo(s * 50, -124).lineTo(s * 14, -132).stroke({ width: 7, color: INK, cap: 'round' });
    } else {
      // Eyes screwed shut into creased chevrons, brows knotted.
      g.moveTo(s * 50, -104).lineTo(s * 26, -96).lineTo(s * 46, -88).stroke({ width: 6, color: INK, cap: 'round', join: 'round' });
      g.moveTo(s * 56, -122).lineTo(s * 30, -112).lineTo(s * 14, -120).stroke({ width: 7, color: INK, cap: 'round', join: 'round' });
    }
  }
  // The grin torn open into a ragged hole, wider and longer for the shriek, the grin's teeth snapped on its rim.
  const w = shriek ? 62 : 52;
  const top = shriek ? -86 : -80;
  const bot = shriek ? 10 : 0;
  g.poly([-w, top + 14, -w * 0.6, top + 4, -w * 0.4, top + 12, -w * 0.1, top, w * 0.2, top + 10, w * 0.5, top + 2, w * 0.8, top + 16, w, top + 26, w * 0.85, bot - 26, w * 0.55, bot - 8, w * 0.2, bot, -w * 0.25, bot - 4, -w * 0.6, bot - 14, -w * 0.95, bot - 30]).fill(INK);
  g.ellipse(0, (top + bot) / 2 + 8, w * 0.5, (bot - top) * 0.26).fill(0x3a2f28);
  g.ellipse(0, bot - 12, w * 0.42, 9).fill(0x8a7b70);
  g.poly([-w * 0.6, top + 4, -w * 0.52, top + 18, -w * 0.44, top + 10]).fill(0xf4efe6);
  g.poly([w * 0.4, top + 4, w * 0.48, top + 20, w * 0.56, top + 4]).fill(0xf4efe6);
  g.poly([-w * 0.2, bot - 2, -w * 0.12, bot - 16, -w * 0.04, bot - 1]).fill(0xf4efe6);
  // Tears in the dust running out from the corners of the mouth.
  for (const s of [-1, 1]) g.moveTo(s * w, top + 22).lineTo(s * (w + 14), top + 16).lineTo(s * (w + 22), top + 26).stroke({ width: 3, color: 0x2b241f });
}

function faceGurgle(g: Graphics) {
  // Lids half down, one eye lower than the other.
  g.ellipse(-30, -94, 15, 7).fill(0xd8c56a).stroke({ width: 3, color: INK });
  g.ellipse(30, -88, 15, 7).fill(0xd8c56a).stroke({ width: 3, color: INK });
  g.rect(-46, -102, 32, 7).fill(DUST);
  g.rect(14, -96, 32, 7).fill(DUST);
  g.circle(-30, -92, 2.5).fill(INK);
  g.circle(30, -86, 2.5).fill(INK);
  // A slack, lopsided mouth bubbling with grey sludge.
  g.poly([-34, -56, -10, -62, 16, -58, 36, -50, 30, -24, 4, -18, -24, -26]).fill(INK);
  g.ellipse(-2, -32, 22, 8).fill(SLUDGE);
  g.circle(-14, -40, 6).stroke({ width: 2, color: 0xd8d8d0 });
  g.circle(10, -44, 4).stroke({ width: 2, color: 0xd8d8d0 });
  g.moveTo(18, -24).quadraticCurveTo(22, -8, 18, 6).stroke({ width: 6, color: SLUDGE, cap: 'round' });
}

/** The crown, tipped to one side, where it sits on the heap; (x, y) moves it. */
export function drawCrown(g: Graphics, x = 0, y = 0) {
  const pts = [-36, -158, -40, -196, -20, -176, 0, -210, 20, -178, 42, -198, 38, -158];
  g.poly(pts.map((v, i) => v + (i % 2 ? y : x))).fill(GOLD).stroke({ width: 3, color: 0x7a5200 });
  g.circle(x, y - 186, 6).fill(0xff3b5c);
  g.circle(x - 24, y - 168, 4).fill(0x3fa9ff);
  g.circle(x + 24, y - 168, 4).fill(0x39ffb0);
}

/**
 * The scorch the cleaner leaves on the dust, laid over the Tyrant on the same
 * bending mesh; `deep` is the second wave, with pits eaten into it. Dark
 * patches with ash edges and grey sludge, never blood.
 */
export function drawScorch(g: Graphics, deep: boolean) {
  const patches = deep
    ? [
        [-84, -92, 22],
        [90, -96, 20],
        [-70, -36, 18],
        [72, -30, 18],
        [24, -148, 18],
        [-20, -154, 14],
      ]
    : [
        [-96, -60, 28],
        [84, -66, 30],
        [-62, -138, 22],
        [56, -136, 22],
        [-104, -16, 22],
        [100, -18, 22],
        [0, -152, 18],
      ];
  for (const [x, y, r] of patches as [number, number, number][]) {
    g.ellipse(x, y, r * 1.2, r * 0.9).fill({ color: 0x9a948c, alpha: 0.55 });
    g.ellipse(x + r * 0.2, y - r * 0.1, r, r * 0.75).fill({ color: 0x2b2420, alpha: 0.85 });
    g.circle(x - r * 0.5, y + r * 0.3, r * 0.45).fill({ color: 0x1e1a17, alpha: 0.9 });
    if (deep) {
      // A pit: a black hole with a pale sludge rim and a drip running from it.
      g.ellipse(x, y, r * 0.55, r * 0.42).fill(0x0c0a09).stroke({ width: 3, color: 0xb8b4aa });
      g.ellipse(x + r * 0.25, y + r * 0.5, r * 0.12, r * 0.35).fill(0xb8b4aa);
    }
  }
}

/** A stubby dust arm reaching along +x from the origin, with three hooked claws at its tip. */
export function drawClaw(g: Graphics, len: number) {
  g.poly([0, -12, len * 0.6, -10, len, -6, len, 6, len * 0.6, 10, 0, 12]).fill(DUST).stroke({ width: 3, color: 0x2b241f });
  for (let i = -1; i <= 1; i++) g.moveTo(len - 2, i * 7).quadraticCurveTo(len + 16, i * 7 - 4, len + 18, i * 7 + 10).stroke({ width: 4, color: INK, cap: 'round' });
}

/**
 * A trigger spray bottle of cleaner with its nozzle at the origin pointing
 * along -x: a white trigger head on a clear bottle of pale green cleaner.
 * `squeeze` pulls the trigger in, 0 to 1. About 1.5 s wide and 2.3 s tall.
 */
export function drawSprayBottle(g: Graphics, s: number, squeeze = 0) {
  const ink = { width: 3, color: 0x1b3b2a };
  g.roundRect(s * 0.3, s * 0.35, s * 1.1, s * 1.9, s * 0.22).fill({ color: 0xe8fff0, alpha: 0.9 }).stroke(ink);
  g.roundRect(s * 0.36, s * 0.9, s * 0.98, s * 1.29, s * 0.18).fill(0x7fe0a0);
  g.roundRect(s * 0.46, s * 1.25, s * 0.78, s * 0.55, s * 0.08).fill(0xffffff).stroke({ width: 2, color: 0x1b3b2a });
  for (const [x, y, r] of [
    [0.66, 1.45, 0.1],
    [0.88, 1.56, 0.07],
    [1.02, 1.4, 0.08],
  ] as const)
    g.circle(s * x, s * y, s * r).stroke({ width: 2, color: 0x2fae5f });
  g.rect(s * 0.6, s * 0.15, s * 0.5, s * 0.22).fill(0xf4f4f4).stroke(ink);
  g.poly([-s * 0.1, -s * 0.12, s * 1.15, -s * 0.2, s * 1.25, s * 0.18, s * 0.35, s * 0.2, s * 0.05, s * 0.1]).fill(0xf4f4f4).stroke(ink);
  g.rect(-s * 0.22, -s * 0.06, s * 0.16, s * 0.12).fill(0x2fae5f).stroke(ink);
  const tx = s * 0.38 - squeeze * s * 0.16;
  g.poly([tx, s * 0.2, tx + s * 0.16, s * 0.2, tx + s * 0.06, s * 0.78, tx - s * 0.08, s * 0.72]).fill(0x2fae5f).stroke(ink);
}

export type JunkKind = 'box' | 'sock' | 'can' | 'paper' | 'pizza' | 'mug' | 'book' | 'bottle';

/** Where each of the twelve pieces of armour sits on the heap, and what it is. */
export const ARMOUR: readonly { kind: JunkKind; x: number; y: number; rot: number }[] = [
  { kind: 'pizza', x: -70, y: -28, rot: -0.2 },
  { kind: 'box', x: 72, y: -30, rot: 0.15 },
  { kind: 'sock', x: -96, y: -76, rot: 0.6 },
  { kind: 'can', x: 100, y: -84, rot: -0.3 },
  { kind: 'paper', x: -4, y: -18, rot: 0.1 },
  { kind: 'mug', x: 44, y: -128, rot: 0.25 },
  { kind: 'book', x: -58, y: -132, rot: -0.35 },
  { kind: 'bottle', x: 112, y: -26, rot: 0.9 },
  { kind: 'paper', x: -114, y: -20, rot: -0.5 },
  { kind: 'sock', x: 80, y: -108, rot: -0.8 },
  { kind: 'can', x: -30, y: -12, rot: 1.4 },
  { kind: 'box', x: 22, y: -26, rot: -0.1 },
];

/** One piece of junk centred on the origin. */
export function drawJunk(g: Graphics, kind: JunkKind) {
  const ink = { width: 2.5, color: 0x1a1410 };
  switch (kind) {
    case 'box':
      g.rect(-22, -18, 44, 36).fill(0xc08a4e).stroke(ink);
      g.moveTo(-22, -6).lineTo(22, -6).stroke({ width: 2, color: 0x8a5d2c });
      g.rect(-6, -18, 12, 12).fill(0xd8b07a);
      break;
    case 'sock':
      g.poly([-8, -22, 8, -22, 8, 6, 22, 10, 22, 22, -8, 22]).fill(0xf4efe6).stroke(ink);
      g.rect(-8, -22, 16, 6).fill(0xc8102e);
      break;
    case 'can':
      g.roundRect(-10, -20, 20, 40, 4).fill(0xd0d8e0).stroke(ink);
      g.rect(-10, -8, 20, 16).fill(0xe0401f);
      break;
    case 'paper':
      g.poly([-18, -14, -4, -20, 16, -12, 20, 6, 6, 18, -14, 14, -20, 0]).fill(0xf4efe6).stroke(ink);
      g.moveTo(-10, -6).lineTo(8, -2).moveTo(-12, 4).lineTo(10, 8).stroke({ width: 1.5, color: 0x9aa4b0 });
      break;
    case 'pizza':
      g.rect(-30, -10, 60, 20).fill(0xd6b27c).stroke(ink);
      g.poly([-20, -10, 0, -26, 22, -10]).fill(0xe8a03a).stroke(ink);
      g.circle(-2, -16, 3).fill(0xc8102e);
      break;
    case 'mug':
      g.roundRect(-12, -14, 24, 28, 4).fill(0x3f7fd0).stroke(ink);
      g.circle(16, 0, 7).stroke({ width: 4, color: 0x3f7fd0 });
      g.ellipse(0, -14, 12, 4).fill(0x5a3a1a);
      break;
    case 'book':
      g.rect(-20, -14, 40, 28).fill(0x7a3fd0).stroke(ink);
      g.rect(-20, -14, 6, 28).fill(0x4a2a8a);
      g.moveTo(-8, -4).lineTo(14, -4).stroke({ width: 2, color: 0xe8e0ff });
      break;
    case 'bottle':
      g.roundRect(-9, -14, 18, 34, 5).fill({ color: 0x3fbf5a, alpha: 0.9 }).stroke(ink);
      g.rect(-4, -24, 8, 10).fill(0x3fbf5a).stroke(ink);
      g.rect(-9, -2, 18, 10).fill(0xf4efe6);
      break;
  }
}
