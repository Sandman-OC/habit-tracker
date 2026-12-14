import type { Graphics } from 'pixi.js';

/**
 * The friends habit's drawings, made in code from plain shapes: the leaping
 * friend silhouettes of Squad Up, the open hands of Tag Team, and the Loner
 * Shade, a hooded shadow that stands for staying in alone. None of them is
 * anybody from an existing story.
 */

/**
 * A friend mid-leap, feet at (0, 0), facing right, the right hand raised for
 * a high-five at HIGH_FIVE_HAND. Drawn as a dark silhouette with a coloured
 * rim, the way anime draws figures against a flash.
 */
export const HIGH_FIVE_HAND = { x: 48, y: -184 } as const;

export function drawLeaper(g: Graphics, fill: number, rim: number) {
  for (const [colour, extra] of [
    [rim, 5],
    [fill, 0],
  ] as const) {
    const limb = { width: 13 + extra, color: colour, cap: 'round' as const, join: 'round' as const };
    // Back leg kicked out behind, front knee up: a running jump.
    g.moveTo(-6, -72).lineTo(-26, -44).lineTo(-48, -24).stroke(limb);
    g.moveTo(6, -72).lineTo(28, -48).lineTo(22, -8).stroke(limb);
    // The free arm swings back for balance; the other reaches up for the slap.
    g.moveTo(-10, -122).lineTo(-34, -104).lineTo(-46, -84).stroke(limb);
    g.moveTo(10, -124).lineTo(32, -150).lineTo(HIGH_FIVE_HAND.x - 4, HIGH_FIVE_HAND.y + 14).stroke(limb);
    g.poly([-18 - extra / 2, -130 - extra / 2, 18 + extra / 2, -130 - extra / 2, 14 + extra / 2, -66, -14 - extra / 2, -66]).fill(colour);
    g.circle(2, -152, 18 + extra / 2).fill(colour);
    g.roundRect(HIGH_FIVE_HAND.x - 11 - extra / 2, HIGH_FIVE_HAND.y - 12 - extra / 2, 22 + extra, 26 + extra, 8).fill(colour);
  }
}

export interface Friend {
  sleeve: number;
  skin: number;
}

/** Each friend's sleeve and skin, in the order they join: one more for each hang-out this week. */
export const FRIENDS: readonly Friend[] = [
  { sleeve: 0xff5fa2, skin: 0xf1c7a3 },
  { sleeve: 0x3fc6ff, skin: 0x8d5a3b },
  { sleeve: 0xffc83d, skin: 0xd9a27a },
  { sleeve: 0x7ce06a, skin: 0x5c3a24 },
  { sleeve: 0xb07cff, skin: 0xe8b890 },
];

const INK = 0x0b0710;
const OUTLINE = { width: 3.5, color: INK, join: 'round' as const, cap: 'round' as const };

/**
 * An open hand held up for a high-five, palm centre at (0, 0), fingers up,
 * its arm reaching in from the left and below. Mirror it with scale.x = -1
 * for a hand coming from the right. `grey` (0 to 1) washes it out, as a
 * missed hand fades.
 */
export function drawHand(g: Graphics, f: Friend, grey = 0) {
  const sleeve = mix(f.sleeve, 0x6b6577, grey);
  const skin = mix(f.skin, 0x8a8492, grey);
  g.moveTo(-340, 90).lineTo(-26, 30).stroke({ width: 40, color: INK, cap: 'round' });
  g.moveTo(-340, 90).lineTo(-26, 30).stroke({ width: 33, color: sleeve, cap: 'round' });
  g.roundRect(-40, 14, 30, 30, 8).fill(0xffffff).stroke(OUTLINE);
  for (const [x, h] of [
    [-19, 34],
    [-7, 40],
    [5, 38],
    [17, 30],
  ] as const)
    g.roundRect(x - 5.5, -16 - h, 11, h + 8, 5.5).fill(skin).stroke(OUTLINE);
  g.roundRect(-25, -20, 50, 48, 16).fill(skin).stroke(OUTLINE);
  // The thumb points toward the centre, where the other palm meets it.
  g.roundRect(18, -6, 26, 12, 6).fill(skin).stroke(OUTLINE);
  g.moveTo(-12, 2).quadraticCurveTo(0, 12, 12, 2).stroke({ width: 2, color: INK, alpha: 0.4 });
}

const SHADE = 0x1b1726;
const SHADE_EDGE = 0x4a3f66;

/**
 * The Loner Shade, centred on (0, 0), about 220 wide and 280 tall: a hood
 * with nothing in it but two pale eyes, over a cloak that frays into wisps.
 * `t` is seconds, for the wisps' drift; `alpha` fades it as it re-forms.
 */
export function drawShade(g: Graphics, t: number, alpha = 1) {
  // The grey mist it gives off: what drains the colour around it.
  for (let i = 0; i < 7; i++) {
    const a = t * 0.6 + (i / 7) * Math.PI * 2;
    g.circle(Math.cos(a) * 92, 10 + Math.sin(a) * 70, 46 + (i % 3) * 10).fill({ color: 0x9a96a6, alpha: 0.07 * alpha });
  }
  // The hem frays into points, left to right, drifting as it floats.
  const hem: number[] = [];
  for (let i = 0; i <= 8; i++) hem.push(-100 + i * 25, 130 + (i % 2 ? -18 : 14) + Math.sin(t * 3 + i) * 8);
  g.poly([-62, -60, -84, 10, -106, 120, ...hem, 106, 120, 84, 10, 62, -60]).fill({ color: SHADE, alpha }).stroke({ width: 3, color: SHADE_EDGE, alpha });
  // Hood: a pointed cowl around a black hollow.
  g.poly([0, -150, 54, -112, 74, -40, 52, 0, -52, 0, -74, -40, -54, -112]).fill({ color: SHADE, alpha }).stroke({ width: 3, color: SHADE_EDGE, alpha });
  g.ellipse(0, -56, 40, 46).fill({ color: 0x000000, alpha });
  // Pale, drooping eyes.
  for (const x of [-16, 16]) g.ellipse(x, -60, 7, 4.5).fill({ color: 0xd8e4ff, alpha });
  g.moveTo(-26, -70).lineTo(-8, -66).moveTo(26, -70).lineTo(8, -66).stroke({ width: 2, color: 0xd8e4ff, alpha: 0.7 * alpha });
}

/** The colour `a` washed toward `b` by p, 0 to 1, channel by channel. */
export function mix(a: number, b: number, p: number): number {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * p) << s;
  return m(16) | m(8) | m(0);
}

/** A colour matrix that keeps `sat` of the colour, 0 grey to 1 full, with Rec. 601 weights. */
export function saturationMatrix(sat: number): number[] {
  const r = 0.299 * (1 - sat);
  const gg = 0.587 * (1 - sat);
  const b = 0.114 * (1 - sat);
  return [r + sat, gg, b, 0, 0, r, gg + sat, b, 0, 0, r, gg, b + sat, 0, 0, 0, 0, 0, 1, 0];
}
