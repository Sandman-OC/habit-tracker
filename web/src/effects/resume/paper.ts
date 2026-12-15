import { Graphics } from 'pixi.js';

/**
 * The drawings Résumé Strike and Résumé Shuriken share: a one-page résumé
 * and the paper shuriken it folds into. Both are drawn about the origin in
 * the plan's 360 x 700 phone units; callers scale them to the screen.
 */

export const JOBS_GREEN = 0x39ffb0;
export const GOLD = 0xffcc33;
const PAPER = 0xf4f6f0;
const CREASE = 0x9aa7b4;

const STAR_R = 34;

export interface StarLook {
  /** The paper's colour: a spin tier's colour, white when left out. */
  colour?: number;
  /** One flat colour and no creases, for the black-and-white impact frame. */
  silhouette?: number;
}

/** An eight-point folded paper star: four long tips, four short, creases to the long tips, a green pin at the centre. */
export function drawStar(g: Graphics, look: StarLook = {}): Graphics {
  const pts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? STAR_R : 10;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  const flat = look.silhouette;
  g.poly(pts).fill(flat ?? (look.colour === undefined || look.colour === 0xffffff ? PAPER : look.colour));
  if (flat === undefined) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
      g.moveTo(0, 0)
        .lineTo(Math.cos(a) * STAR_R, Math.sin(a) * STAR_R)
        .stroke({ width: 1.5, color: CREASE });
    }
  }
  g.circle(0, 0, 4).fill(flat === undefined ? JOBS_GREEN : flat === 0xffffff ? 0x000000 : 0xffffff);
  return g;
}

/** A one-page résumé: an 80 x 104 sheet, a photo box and seven lines of text. */
export function drawResume(g: Graphics): Graphics {
  g.rect(-40, -52, 80, 104).fill(0xfbfbf7);
  g.rect(-32, -44, 22, 22).fill(0xc9d3dc);
  for (let i = 0; i < 7; i++) {
    const head = i < 2;
    g.rect(head ? -4 : -32, head ? -42 + i * 10 : -14 + (i - 2) * 11, head ? 36 : 64, 3).fill(0xc9d3dc);
  }
  return g;
}
