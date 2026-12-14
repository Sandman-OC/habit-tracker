import { Container, Graphics } from 'pixi.js';
import { bigText, clamp, easeOut, easeOutBack, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { waterLine } from './rules.ts';

/**
 * Tidal Burst, the water habit's tick: a curling wave sweeps across the
 * screen, slams into the row as a two-frame black-and-white impact frame,
 * then bursts into rings, droplets and ザバァッ ("zabaa", a crashing-water
 * sound word), with the glass count or HYDRATED under it.
 *
 * Drawn on the plan preview's 360 × 700 phone and scaled to the screen, with
 * its timing: the wave lands at 600 ms and the effect ends at 2.1 seconds.
 */

export const TIDAL_MS = 2100;
/** The wave's crest reaches the row here: the impact frame, the splash and the boom. */
export const TIDAL_HIT_MS = 600;
/** The impact frame: black with white shapes, then white with black, then the splash. */
const INK_FLIP_MS = 655;
const INK_END_MS = 710;

const WATER_STOPS = [
  [0, '#c9f3ff'],
  [0.22, '#2b9bff'],
  [1, '#062a6b'],
] as const;

/** A drop: round at the bottom, pointed at the top, as an anime splash draws water. */
export function drop(g: Graphics, x: number, y: number, r: number) {
  g.moveTo(x, y - r * 1.7)
    .quadraticCurveTo(x + r * 1.1, y - r * 0.1, x, y + r)
    .quadraticCurveTo(x - r * 1.1, y - r * 0.1, x, y - r * 1.7);
}

/** Impact lines: thin wedges from a ring around (x, y) out past the screen's edge. */
function impactLines(g: Graphics, x: number, y: number, inner: number, reach: number, colour: number) {
  const n = 36;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2) * 0.05;
    const w = 0.022 + (i % 3) * 0.012;
    const r0 = inner * (1 + (i % 4) * 0.25);
    g.poly([x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a - w) * reach, y + Math.sin(a - w) * reach, x + Math.cos(a + w) * reach, y + Math.sin(a + w) * reach]).fill(colour);
  }
}

export const playTidalBurst: TickEffect = (o) => {
  const line = waterLine(o.checkin) + (o.count > 1 ? ` · ×${o.count}` : '');
  return runOverlay({
    effect: 'tidal-burst',
    label: `${o.habit.name}: Tidal Burst, ${line}`,
    durationMs: TIDAL_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'surge', at: 0 },
      { cue: 'splash', at: TIDAL_HIT_MS },
      { cue: 'boom', at: TIDAL_HIT_MS },
      { cue: 'bubbles', at: TIDAL_HIT_MS + 160 },
    ],
    build(stage: Container, { W, H }, shake, mark): Track[] {
      const sx = W / 360;
      const sy = H / 700;
      const X = (x: number) => x * sx;
      const reach = Math.hypot(W, H);
      // The row the wave hits, kept far enough from the edges for the crest above it and the words below.
      const ry = clamp(o.target.y, H * 0.3, H * 0.78);
      const rx = W / 2;

      /** The wave as the preview draws it: a wall rising from the bottom left to a crest that curls over at crestX. */
      const wave = (g: Graphics, crestX: number) => {
        const t = crestX;
        const r = ry - 230 * sy;
        const Y = (dy: number) => r + dy * sy;
        g.moveTo(X(-40), H + 20)
          .lineTo(X(-40), Y(150))
          .bezierCurveTo(X(t * 0.35), Y(120), X(t - 150), Y(10), X(t - 40), Y(0))
          .bezierCurveTo(X(t + 40), Y(-8), X(t + 84), Y(60), X(t + 34), Y(92))
          .bezierCurveTo(X(t + 2), Y(108), X(t - 22), Y(80), X(t - 12), Y(122))
          .bezierCurveTo(X(t + 30), Y(200), X(t + 90), 560 * sy, X(t + 140), H + 20)
          .closePath();
      };

      const dim = new Graphics().rect(0, 0, W, H).fill(0x041e50);
      dim.alpha = 0;

      // The sweep: a gradient of water seen through the wave's shape, foam on the crest, speed lines behind.
      const water = verticalGradient(W, H - (ry - 230 * sy) + 20, WATER_STOPS);
      water.y = ry - 230 * sy;
      const waveMask = new Graphics();
      water.mask = waveMask;
      const foam = new Graphics();
      const sweep = new Container();
      sweep.addChild(water, waveMask, foam);

      // The impact frame, redrawn black-on-white and white-on-black.
      const ink = new Graphics();
      ink.visible = false;
      const bubbles = Array.from({ length: 26 }, () => ({ x: Math.random() * W, y: H * (0.15 + Math.random() * 0.75), r: (4 + Math.random() * 11) * sx }));

      // The splash.
      const rings = new Graphics();
      const spray = new Graphics();
      const droplets = Array.from({ length: 70 }, () => ({
        a: -Math.PI * (0.05 + Math.random() * 0.9),
        v: (200 + Math.random() * 500) * sy,
        r: (2 + Math.random() * 5) * sx,
      }));
      const word = bigText('ザバァッ', Math.min(58 * sx, 64), 0xe8f7ff, 0x0a3d91, Math.min(58 * sx, 64) * 0.18, JAPANESE);
      word.position.set(rx, ry - 120 * sy);
      word.rotation = -0.12;
      word.visible = false;
      const lineSize = line === 'HYDRATED' ? 22 : 18;
      const sub = bigText(line, Math.min(lineSize * sx, lineSize * 1.2), 0xffffff, 0x0a3d91, lineSize * 0.3);
      sub.position.set(rx, ry - 58 * sy);
      sub.visible = false;
      sub.scale.set(Math.min(1, (W * 0.9) / Math.max(1, sub.width)));

      stage.addChild(dim, sweep, ink, rings, spray, word, sub);

      return [
        { start: 0, end: 150, update: (p) => (dim.alpha = 0.45 * p) },
        {
          start: 0,
          end: TIDAL_HIT_MS,
          enter: () => mark('wave'),
          update: (p) => {
            const crest = lerp(-60, 288, p);
            const top = ry - 230 * sy;
            waveMask.clear();
            wave(waveMask, crest);
            waveMask.fill(0xffffff);
            foam.clear();
            for (let i = 0; i < 14; i++) {
              const q = i / 13;
              foam.circle(X(lerp(crest - 150, crest + 34, q)), top + ((1 - q) * 26 + Math.sin(i * 2.1) * 4) * sy, (3 + (i % 3) * 2) * sx).fill(0xffffff);
            }
            for (let i = 0; i < 9; i++) {
              const y = top + (40 + i * 34) * sy;
              foam.moveTo(X(crest - 230 - i * 9), y).lineTo(X(crest - 120 - i * 14), y + 4 * sy).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
            }
          },
          exit: () => (sweep.visible = false),
        },
        {
          start: TIDAL_HIT_MS,
          end: INK_END_MS,
          enter: () => (ink.visible = true),
          update: (_p, t) => {
            const dark = t < INK_FLIP_MS;
            mark(dark ? 'impact-black' : 'impact-white');
            const fg = dark ? 0xffffff : 0x000000;
            ink.clear().rect(0, 0, W, H).fill(dark ? 0x000000 : 0xffffff);
            impactLines(ink, rx, ry, 90 * sx, reach, fg);
            wave(ink, 280.8);
            ink.fill(fg);
            for (const b of bubbles) drop(ink, b.x, b.y, b.r);
            ink.fill(fg);
          },
          exit: () => (ink.visible = false),
        },
        { start: TIDAL_HIT_MS, end: 1120, update: (p) => shake(12 * (1 - p)) },
        {
          start: INK_END_MS,
          end: TIDAL_MS,
          enter: () => mark('splash'),
          update: (_p, t) => {
            const n = (t - INK_END_MS) / 1000;
            rings.clear();
            for (let i = 0; i < 3; i++) {
              const r = (n * 420 - i * 50) * sx;
              if (r > 0) rings.ellipse(rx, ry, r, r * 0.35).stroke({ width: 4, color: 0xb4e6ff, alpha: clamp(1 - r / (380 * sx)) });
            }
            spray.clear();
            for (const d of droplets) {
              const x = rx + Math.cos(d.a) * d.v * n;
              const y = ry + Math.sin(d.a) * d.v * n + 900 * sy * n * n;
              drop(spray, x, y, d.r);
              spray.fill(d.r > 5 * sx ? 0xe8f7ff : 0x3fa9ff);
            }
          },
        },
        {
          start: INK_END_MS,
          end: INK_END_MS + 180,
          enter: () => (word.visible = true),
          update: (p) => word.scale.set(lerp(2, 1, easeOutBack(p))),
        },
        {
          start: 860,
          end: 960,
          enter: () => (sub.visible = true),
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: 1650, end: TIDAL_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
