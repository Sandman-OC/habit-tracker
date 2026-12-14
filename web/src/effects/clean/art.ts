import { Graphics } from 'pixi.js';

/**
 * The drawings Sparkle Sweep and Scrub Down share: the four-point sparkle,
 * the broom, the sponge, the Dust Tyrant and the junk it wears as armour.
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

/** The heap under the junk: a lumpy mound of dust with angry eyes, a jagged grin and a crown. */
export function drawTyrant(g: Graphics) {
  const DUST = 0x6d6259;
  const pts = [-120, 0, -128, -40, -108, -86, -86, -120, -52, -150, -14, -170, 24, -166, 62, -146, 96, -114, 118, -74, 126, -32, 120, 0];
  g.poly(pts).fill(DUST).stroke({ width: 4, color: 0x2b241f });
  // Fluff along the outline.
  for (let i = 0; i < pts.length - 2; i += 2) g.circle(pts[i]!, pts[i + 1]!, 10 + (i % 3) * 4).fill(DUST);
  g.ellipse(-20, -60, 70, 40).fill({ color: 0x5a5049, alpha: 0.7 });
  // Eyes and brows.
  g.poly([-52, -104, -14, -96, -18, -84, -50, -90]).fill(0xffe14a).stroke({ width: 3, color: 0x1a1410 });
  g.poly([52, -104, 14, -96, 18, -84, 50, -90]).fill(0xffe14a).stroke({ width: 3, color: 0x1a1410 });
  g.circle(-26, -92, 4).fill(0x1a1410);
  g.circle(26, -92, 4).fill(0x1a1410);
  g.moveTo(-58, -116).lineTo(-12, -104).stroke({ width: 7, color: 0x1a1410, cap: 'round' });
  g.moveTo(58, -116).lineTo(12, -104).stroke({ width: 7, color: 0x1a1410, cap: 'round' });
  // A jagged grin.
  g.poly([-40, -62, -26, -52, -14, -62, 0, -50, 14, -62, 26, -52, 40, -62, 30, -40, -30, -40]).fill(0x1a1410);
  g.poly([-26, -52, -20, -44, -14, -60]).fill(0xf4efe6);
  g.poly([14, -60, 20, -44, 26, -52]).fill(0xf4efe6);
  // The crown, tipped to one side.
  g.poly([-36, -158, -40, -196, -20, -176, 0, -210, 20, -178, 42, -198, 38, -158]).fill(GOLD).stroke({ width: 3, color: 0x7a5200 });
  g.circle(0, -186, 6).fill(0xff3b5c);
  g.circle(-24, -168, 4).fill(0x3fa9ff);
  g.circle(24, -168, 4).fill(0x39ffb0);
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
