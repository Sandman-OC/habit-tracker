import type { Graphics } from 'pixi.js';

/**
 * The friends habit's drawings, made in code from plain shapes: the leaping
 * friend silhouettes of Squad Up, the open hands and the two fighters of
 * Tag Team, and the Loner Shade, a hooded shadow that stands for staying in
 * alone. None of them is anybody from an existing story.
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

/** The shade's hood outline about its centre, shared by its drawing and its impact-frame silhouette. */
const HOOD = [0, -150, 54, -112, 74, -40, 52, 0, -52, 0, -74, -40, -54, -112];

/** The cloak's outline at `t` seconds: the hem frays into points, left to right, drifting as it floats. */
function cloakAt(t: number): number[] {
  const hem: number[] = [];
  for (let i = 0; i <= 8; i++) hem.push(-100 + i * 25, 130 + (i % 2 ? -18 : 14) + Math.sin(t * 3 + i) * 8);
  return [-62, -60, -84, 10, -106, 120, ...hem, 106, 120, 84, 10, 62, -60];
}

/**
 * The Loner Shade, centred on (0, 0), about 220 wide and 280 tall: a hood
 * with nothing in it but two pale eyes, over a cloak that frays into wisps.
 * `t` is seconds, for the wisps' drift; `alpha` fades it as it re-forms.
 * `brace`, 0 to 1, pushes two shadow arms down toward the viewer, claws
 * spread, as it holds back the Twin Wave, and narrows its eyes.
 */
export function drawShade(g: Graphics, t: number, alpha = 1, brace = 0) {
  // The grey mist it gives off: what drains the colour around it.
  for (let i = 0; i < 7; i++) {
    const a = t * 0.6 + (i / 7) * Math.PI * 2;
    g.circle(Math.cos(a) * 92, 10 + Math.sin(a) * 70, 46 + (i % 3) * 10).fill({ color: 0x9a96a6, alpha: 0.07 * alpha });
  }
  g.poly(cloakAt(t)).fill({ color: SHADE, alpha }).stroke({ width: 3, color: SHADE_EDGE, alpha });
  if (brace > 0) {
    for (const side of [-1, 1]) {
      const hx = side * (70 - 34 * brace);
      const hy = 20 + 130 * brace;
      g.moveTo(side * 64, -30).lineTo(hx, hy).stroke({ width: 26, color: SHADE_EDGE, alpha, cap: 'round' });
      g.moveTo(side * 64, -30).lineTo(hx, hy).stroke({ width: 20, color: SHADE, alpha, cap: 'round' });
      for (let f = -2; f <= 2; f++) {
        const a = Math.PI / 2 + f * 0.32;
        g.moveTo(hx, hy).lineTo(hx + Math.cos(a) * 26, hy + Math.sin(a) * 26).stroke({ width: 7, color: SHADE, alpha, cap: 'round' });
      }
      g.circle(hx, hy, 15).fill({ color: SHADE, alpha }).stroke({ width: 2, color: SHADE_EDGE, alpha });
    }
  }
  // Hood: a pointed cowl around a black hollow.
  g.poly(HOOD).fill({ color: SHADE, alpha }).stroke({ width: 3, color: SHADE_EDGE, alpha });
  g.ellipse(0, -56, 40, 46).fill({ color: 0x000000, alpha });
  // Pale, drooping eyes; bracing, they narrow to slits.
  for (const x of [-16, 16]) g.ellipse(x, -60, 7 + 2 * brace, 4.5 * (1 - 0.6 * brace)).fill({ color: 0xd8e4ff, alpha });
  g.moveTo(-26, -70 + 4 * brace)
    .lineTo(-8, -66 + 2 * brace)
    .moveTo(26, -70 + 4 * brace)
    .lineTo(8, -66 + 2 * brace)
    .stroke({ width: 2, color: 0xd8e4ff, alpha: 0.7 * alpha });
}

/** A fixed pattern of cracks from the shade's chest outward, each a jagged polyline in shade units. */
const CRACKS: readonly (readonly number[])[] = (() => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2 + rnd() * 0.4;
    const pts = [0, -30];
    let r = 0;
    for (let j = 1; j <= 6; j++) {
      r += 16 + rnd() * 14;
      const wob = (rnd() - 0.5) * 0.6;
      pts.push(Math.cos(a + wob) * r, -30 + Math.sin(a + wob) * r * 1.3);
    }
    return pts;
  });
})();

/**
 * The shade as an impact frame shows it while the Twin Wave breaks through:
 * its body in `body`, a halo of `light` round it and cracks of light
 * spreading from its chest, `crack` from 0 (none) to 1 (out to its edges).
 * Centred on (x, y) at `scale`, in the caller's coordinates.
 */
export function drawShadeCracking(g: Graphics, x: number, y: number, scale: number, light: number, body: number, crack: number) {
  const map = (pts: readonly number[]) => pts.map((v, i) => (i % 2 ? y + v * scale : x + v * scale));
  const outlines = [map(cloakAt(0)), map(HOOD)];
  for (const p of outlines) g.poly(p).stroke({ width: 16 * scale + 6, color: light, join: 'round' });
  for (const p of outlines) g.poly(p).fill(body);
  for (const c of CRACKS) {
    const n = Math.max(2, Math.ceil((c.length / 2) * crack));
    const pts = map(c.slice(0, n * 2));
    g.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
    g.stroke({ width: (3 + 5 * crack) * scale + 1, color: light, join: 'round', cap: 'round' });
  }
  g.circle(x, y - 30 * scale, (10 + 30 * crack) * scale).fill(light);
}

/** You, the player, in orange, standing beside your first friend. */
export const YOU: Friend = { sleeve: 0xff8a3d, skin: 0xe0ac85 };

export type Pose = 'stand' | 'cup' | 'thrust';

/**
 * A fighter seen from behind, facing the shade up the screen, feet at
 * (0, 0), about 140 tall. `toward` is the side, -1 left or 1 right, where
 * the hands cup the charge at the hip and toward which they thrust the wave.
 * `stance`, 0 to 1, widens the legs from standing to braced.
 */
export function drawFighter(g: Graphics, f: Friend, pose: Pose, toward: -1 | 1, stance = 0) {
  const pants = 0x2b2440;
  const hair = 0x1a1222;
  const limb = (width: number, color: number) => ({ width, color, cap: 'round' as const, join: 'round' as const });
  for (const [w, c] of [
    [17, INK],
    [12, pants],
  ] as const) {
    g.moveTo(-9, -50).lineTo(-13 - 6 * stance, -24).lineTo(-15 - 12 * stance, 0).stroke(limb(w, c));
    g.moveTo(9, -50).lineTo(13 + 6 * stance, -24).lineTo(15 + 12 * stance, 0).stroke(limb(w, c));
  }
  const hands: [number, number][] =
    pose === 'stand'
      ? [
          [-25, -52],
          [25, -52],
        ]
      : pose === 'cup'
        ? [
            [toward * 30 - 5, -62],
            [toward * 30 + 5, -58],
          ]
        : [
            [toward * 18 - 6, -132],
            [toward * 18 + 6, -128],
          ];
  const shoulders: [number, number][] = [
    [-17, -94],
    [17, -94],
  ];
  for (const [w, c] of [
    [15, INK],
    [10, f.sleeve],
  ] as const)
    shoulders.forEach(([sx, sy], i) => {
      const [hx, hy] = hands[i]!;
      // The elbow bows out from the body, away from where the hands meet.
      const ex = (sx + hx) / 2 + (i ? 9 : -9);
      const ey = (sy + hy) / 2 + 6;
      g.moveTo(sx, sy).lineTo(ex, ey).lineTo(hx, hy).stroke(limb(w, c));
    });
  g.roundRect(-19, -102, 38, 56, 13).fill(f.sleeve).stroke(OUTLINE);
  g.roundRect(-6, -110, 12, 10, 4).fill(f.skin).stroke(OUTLINE);
  for (const [hx, hy] of hands) g.circle(hx, hy, 6.5).fill(f.skin).stroke(OUTLINE);
  // The back of the head, ears either side.
  g.circle(-15, -120, 4.5).fill(f.skin).stroke({ width: 2, color: INK });
  g.circle(15, -120, 4.5).fill(f.skin).stroke({ width: 2, color: INK });
  g.circle(0, -122, 15).fill(hair).stroke(OUTLINE);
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
