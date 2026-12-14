import type { Graphics } from 'pixi.js';

/**
 * The Takeout Goblin: a grease-stained paper delivery bag with a jagged mouth
 * of teeth, drawn around its base at (0, 0), `s` tall. `chomp` from 0 to 1
 * opens the mouth; it chomps to the beat.
 */

export const BAG = 0xc89a64;
const BAG_DARK = 0x8a6236;
const GREASE = 0x6b4a22;

export const GOBLIN_TAUNTS = ['Just order in.', 'Delivery’s faster.', 'Prep is for nerds.', 'Free delivery tonight!', 'Leftovers? Gross.'] as const;

export function drawGoblin(g: Graphics, s: number, chomp: number) {
  const w = s * 0.78;
  const top = -s;
  // Arms first, so the bag hides their roots.
  for (const side of [-1, 1]) {
    g.moveTo(side * w * 0.46, -s * 0.45)
      .quadraticCurveTo(side * w * 0.8, -s * 0.5, side * w * 0.74, -s * 0.22)
      .stroke({ width: s * 0.06, color: BAG_DARK, cap: 'round' });
    g.circle(side * w * 0.74, -s * 0.2, s * 0.05).fill(BAG_DARK);
  }
  // The bag narrows a little toward the top; its folded rim is ragged.
  const pts = [-w / 2, 0, w / 2, 0];
  for (let i = 8; i >= 0; i--) pts.push(-w * 0.46 + (i * w * 0.92) / 8, top + (i % 2 ? s * 0.05 : 0));
  g.poly(pts).fill(BAG).stroke({ width: 3, color: 0x000000 });
  g.rect(-w * 0.46, top + s * 0.05, w * 0.92, s * 0.09).fill({ color: BAG_DARK, alpha: 0.6 });
  // Grease stains.
  for (const [x, y, r] of [
    [-0.24, -0.25, 0.09],
    [0.22, -0.68, 0.06],
    [0.28, -0.18, 0.05],
    [-0.12, -0.75, 0.04],
  ] as const)
    g.ellipse(w * x, s * y, s * r * 1.3, s * r).fill({ color: GREASE, alpha: 0.45 });
  // Angry eyes under a crease.
  for (const side of [-1, 1]) {
    g.circle(side * w * 0.18, -s * 0.62, s * 0.075).fill(0xffffff).stroke({ width: 2, color: 0x000000 });
    g.circle(side * w * 0.17, -s * 0.6, s * 0.035).fill(0x000000);
    g.moveTo(side * w * 0.3, -s * 0.74).lineTo(side * w * 0.06, -s * 0.68).stroke({ width: 4, color: 0x000000, cap: 'round' });
  }
  // The mouth: a dark gap with a row of teeth top and bottom.
  const mw = w * 0.62;
  const mh = s * (0.08 + 0.16 * chomp);
  const my = -s * 0.4;
  g.roundRect(-mw / 2, my - mh / 2, mw, mh, mh * 0.3).fill(0x2a0d0d).stroke({ width: 3, color: 0x000000 });
  const teeth = 7;
  for (let i = 0; i < teeth; i++) {
    const x0 = -mw / 2 + (i * mw) / teeth;
    const x1 = x0 + mw / teeth;
    g.poly([x0, my - mh / 2, x1, my - mh / 2, (x0 + x1) / 2, my - mh / 2 + s * 0.06]).fill(0xfffbe8).stroke({ width: 1.5, color: 0x000000 });
    g.poly([x0, my + mh / 2, x1, my + mh / 2, (x0 + x1) / 2, my + mh / 2 - s * 0.05]).fill(0xfffbe8).stroke({ width: 1.5, color: 0x000000 });
  }
  // A receipt stapled to its side.
  g.rect(w * 0.18, -s * 0.3, w * 0.2, s * 0.24).fill(0xf4f1e8).stroke({ width: 1.5, color: 0x000000 });
  for (let i = 0; i < 4; i++) g.moveTo(w * 0.21, -s * (0.26 - i * 0.05)).lineTo(w * 0.35, -s * (0.26 - i * 0.05)).stroke({ width: 1, color: 0x666666 });
}
