import type { Graphics } from 'pixi.js';

/**
 * Drawings Let Him Cook and Bug Fry share: the wok, its flames and a bug.
 * Each draws into a Graphics around (x, y) at width w, so the effect and the
 * game place them where they need them.
 */

export const WOK_STEEL = 0x2a2d36;
export const WOK_RIM = 0x8a90a0;
export const FLAME_COLOURS = [0xff5a1f, 0xff9a1f, 0xffe066] as const;

/** A wok seen from the front: a deep bowl with a rim and a long handle to the right; (x, y) is the middle of its rim. */
export function drawWok(g: Graphics, x: number, y: number, w: number) {
  const h = w * 0.36;
  g.moveTo(x - w / 2, y)
    .bezierCurveTo(x - w * 0.42, y + h * 1.05, x + w * 0.42, y + h * 1.05, x + w / 2, y)
    .closePath()
    .fill(WOK_STEEL)
    .stroke({ width: Math.max(2, w * 0.018), color: 0x000000 });
  // The shine along the bowl.
  g.moveTo(x - w * 0.34, y + h * 0.25)
    .bezierCurveTo(x - w * 0.24, y + h * 0.62, x + w * 0.05, y + h * 0.72, x + w * 0.2, y + h * 0.66)
    .stroke({ width: Math.max(2, w * 0.02), color: 0x5a6070, alpha: 0.8, cap: 'round' });
  g.roundRect(x - w * 0.53, y - w * 0.025, w * 1.06, w * 0.05, w * 0.025)
    .fill(WOK_RIM)
    .stroke({ width: Math.max(1.5, w * 0.012), color: 0x000000 });
  g.roundRect(x + w * 0.5, y - w * 0.02, w * 0.32, w * 0.045, w * 0.02)
    .fill(0x3b2416)
    .stroke({ width: Math.max(1.5, w * 0.012), color: 0x000000 });
}

/**
 * Flames licking up the wok's sides and over its rim. `t` in seconds keeps
 * them flickering; `height` scales them, 1 for a steady flame, more for a flare.
 */
export function drawFlames(g: Graphics, x: number, y: number, w: number, t: number, height = 1) {
  const n = 9;
  for (let layer = 0; layer < FLAME_COLOURS.length; layer++) {
    const shrink = 1 - layer * 0.28;
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1);
      const fx = x + (q - 0.5) * w * 0.95 * shrink;
      const flick = 0.75 + 0.25 * Math.sin(t * 13 + i * 1.7 + layer) + 0.15 * Math.sin(t * 29 + i * 3.1);
      // Taller in the middle, where the burner is.
      const fh = w * 0.34 * height * shrink * flick * (0.55 + 0.45 * Math.sin(q * Math.PI));
      const fw = w * 0.09 * shrink;
      const base = y + w * 0.02;
      g.moveTo(fx - fw, base)
        .quadraticCurveTo(fx - fw * 0.9, base - fh * 0.55, fx + Math.sin(t * 9 + i) * fw * 0.6, base - fh)
        .quadraticCurveTo(fx + fw * 0.9, base - fh * 0.55, fx + fw, base)
        .closePath()
        .fill({ color: FLAME_COLOURS[layer]!, alpha: 0.9 });
    }
  }
}

/** A cartoon bug, a code bug: a green shell split down the middle, six legs and two antennae, facing up. `step` swings its legs. */
export function drawBug(g: Graphics, r: number, step: number) {
  const leg = Math.sin(step) * r * 0.35;
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const ly = -r * 0.45 + j * r * 0.45;
      const swing = (j % 2 === 0 ? leg : -leg) * side;
      g.moveTo(side * r * 0.5, ly)
        .lineTo(side * r * 1.25, ly + swing - r * 0.1)
        .stroke({ width: Math.max(1.5, r * 0.16), color: 0x111111, cap: 'round' });
    }
    g.moveTo(side * r * 0.2, -r * 0.95)
      .lineTo(side * r * 0.65, -r * 1.55 + leg * 0.3 * side)
      .stroke({ width: Math.max(1, r * 0.12), color: 0x111111, cap: 'round' });
  }
  g.ellipse(0, -r * 0.8, r * 0.42, r * 0.34).fill(0x1a1a1a);
  g.ellipse(0, r * 0.1, r * 0.72, r * 0.9).fill(0x37d67a).stroke({ width: Math.max(1.5, r * 0.14), color: 0x0b3b1f });
  g.moveTo(0, -r * 0.75).lineTo(0, r).stroke({ width: Math.max(1, r * 0.1), color: 0x0b3b1f });
  g.circle(-r * 0.3, -r * 0.1, r * 0.14).fill(0x0b3b1f);
  g.circle(r * 0.32, r * 0.35, r * 0.12).fill(0x0b3b1f);
}

/** The wok's outline in one colour, around the middle of its rim at (x, y): an impact frame's silhouette. */
export function drawWokInk(g: Graphics, x: number, y: number, w: number, colour: number) {
  const h = w * 0.36;
  g.moveTo(x - w / 2, y)
    .bezierCurveTo(x - w * 0.42, y + h * 1.05, x + w * 0.42, y + h * 1.05, x + w / 2, y)
    .closePath()
    .fill(colour);
  g.rect(x - w * 0.53, y - w * 0.025, w * 1.06, w * 0.05).fill(colour);
  g.rect(x + w * 0.5, y - w * 0.02, w * 0.32, w * 0.045).fill(colour);
}

/** A bug's outline in one colour at (x, y), turned by `rotation`: an impact frame's silhouette. */
export function drawBugInk(g: Graphics, x: number, y: number, r: number, rotation: number, colour: number) {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  const at = (px: number, py: number): [number, number] => [x + px * c - py * s, y + px * s + py * c];
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const ly = -r * 0.45 + j * r * 0.45;
      g.moveTo(...at(side * r * 0.5, ly)).lineTo(...at(side * r * 1.35, ly - r * 0.1));
    }
    g.moveTo(...at(side * r * 0.2, -r * 0.95)).lineTo(...at(side * r * 0.7, -r * 1.6));
  }
  g.stroke({ width: Math.max(2, r * 0.2), color: colour, cap: 'round' });
  g.circle(...at(0, -r * 0.8), r * 0.44).fill(colour);
  // The shell drawn as a polygon, so it turns with the bug.
  const shell: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    shell.push(...at(Math.cos(a) * r * 0.8, r * 0.1 + Math.sin(a) * r * 1));
  }
  g.poly(shell).fill(colour);
}
