import { Container, Graphics } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { tickLine } from '../../habits.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { drawSneaker, WALK_YELLOW } from './drawings.ts';
import { STRIDE_TITLE } from './rules.ts';

/**
 * Stride Dash, the walking habit's tick: speed lines rush past the row, a
 * sneaker stamps down on it with a ring of dust and a white shockwave, then
 * ダッ ("da", the sound word for a dash), 30 MIN and tickLine()'s line.
 * Sizes are the plan's 360 x 700 phone units scaled to the screen.
 */

export const STRIDE_MS = 2000;
/** The sneaker lands on the row here: the shockwave, the dust and the shake. */
export const STAMP_MS = 360;

export const playStrideDash: TickEffect = (o) => {
  const line = tickLine(o.checkin) + (o.count > 1 ? ` · ×${o.count}` : '');
  return runOverlay({
    effect: 'stride-dash',
    label: `${o.habit.name}: Stride Dash, ${STRIDE_TITLE}, ${line}`,
    durationMs: STRIDE_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'dash', at: 0 },
      { cue: 'stomp', at: STAMP_MS },
      { cue: 'shockwave', at: STAMP_MS },
    ],
    build(stage: Container, { W, H }, shake, mark): Track[] {
      const u = Math.min(W / 360, H / 700);
      // Kept clear of the edges, so ダッ above the row and the lines below it stay on screen.
      const ry = clamp(o.target.y, H * 0.32, H * 0.72);
      const rx = W / 2;

      const dim = new Graphics().rect(0, 0, W, H).fill(0x0a0818);
      dim.alpha = 0;

      // Speed lines: streaks in a band around the row, rushing right to left.
      const streaks = Array.from({ length: 34 }, (_, i) => ({
        y: ry + (Math.random() - 0.5) * 260 * u,
        len: (60 + Math.random() * 200) * u,
        v: (1400 + Math.random() * 1800) * u,
        x0: Math.random() * W * 1.6,
        w: 1.5 + Math.random() * 4,
        colour: i % 3 === 0 ? WALK_YELLOW : 0xffffff,
      }));
      const lines = new Graphics();

      const shoe = new Graphics();
      drawSneaker(shoe);
      const shoeScale = 1.1 * u;
      shoe.scale.set(shoeScale);
      shoe.position.set(rx, -100 * u);
      shoe.rotation = -0.35;
      const trail = new Graphics();

      const ring = new Graphics();
      const dust = Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * Math.PI * 2 + Math.random() * 0.2, v: (150 + Math.random() * 170) * u, r: (8 + Math.random() * 12) * u }));
      const puffs = new Graphics();
      const sparks = Array.from({ length: 18 }, () => ({ a: -Math.PI * (0.05 + Math.random() * 0.9), v: (260 + Math.random() * 420) * u }));
      const sparkG = new Graphics();
      const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
      flash.visible = false;

      const wordSize = Math.min(78 * u, 84);
      const word = bigText('ダッ', wordSize, 0xffffff, 0x2a2100, wordSize * 0.16, JAPANESE);
      word.position.set(rx, ry - 150 * u);
      word.rotation = -0.1;
      word.visible = false;
      const title = bigText(STRIDE_TITLE, Math.min(34 * u, 40), WALK_YELLOW, 0x000000, 6);
      title.position.set(rx, ry + 86 * u);
      title.visible = false;
      const sub = bigText(line, Math.min(20 * u, 24), 0xffffff, 0x000000, 5);
      sub.position.set(rx, ry + 128 * u);
      sub.visible = false;
      sub.scale.set(Math.min(1, (W * 0.9) / Math.max(1, sub.width)));

      const shock = new ShockwaveFilter({ center: { x: rx, y: ry }, amplitude: 26, wavelength: 150, speed: 1200, brightness: 1.2, radius: -1, time: 0 });

      stage.addChild(dim, lines, ring, puffs, trail, shoe, sparkG, flash, word, title, sub);

      return [
        { start: 0, end: 150, update: (p) => (dim.alpha = 0.55 * p) },
        {
          start: 0,
          end: 1700,
          update: (_p, t) => {
            lines.clear();
            const fade = t > 1300 ? 1 - (t - 1300) / 400 : 1;
            for (const s of streaks) {
              const span = W + s.len + 200;
              const x = W + 100 - ((s.x0 + (s.v * t) / 1000) % span);
              lines.moveTo(x, s.y).lineTo(x + s.len, s.y).stroke({ width: s.w, color: s.colour, alpha: 0.75 * fade });
            }
          },
        },
        {
          start: 0,
          end: STAMP_MS,
          enter: () => mark('dash'),
          update: (p) => {
            const y = lerp(-100 * u, ry, easeIn(p));
            shoe.position.y = y;
            shoe.rotation = lerp(-0.35, 0, p);
            trail.clear();
            for (let i = 0; i < 5; i++) {
              const x = rx + (i - 2) * 26 * u;
              trail.moveTo(x, y - 60 * u - i * 8 * u).lineTo(x, y - (160 + 40 * p) * u).stroke({ width: 3, color: 0xffffff, alpha: 0.6 });
            }
          },
          exit: () => trail.clear(),
        },
        {
          start: STAMP_MS,
          end: STAMP_MS + 60,
          enter: () => {
            mark('stamp');
            flash.visible = true;
            stage.filters = [shock];
          },
          update: (p) => (flash.alpha = 0.6 * (1 - p)),
          exit: () => (flash.visible = false),
        },
        // The sneaker squashes on landing, then springs back.
        {
          start: STAMP_MS,
          end: STAMP_MS + 300,
          update: (p) => {
            const k = Math.sin(p * Math.PI) * (1 - p);
            shoe.scale.set(shoeScale * (1 + 0.35 * k), shoeScale * (1 - 0.35 * k));
            shoe.position.y = ry;
          },
        },
        { start: STAMP_MS, end: STAMP_MS + 420, update: (p) => shake(14 * (1 - p)) },
        {
          start: STAMP_MS,
          end: STAMP_MS + 800,
          update: (p) => (shock.time = (p * 800) / 1000),
          exit: () => (stage.filters = []),
        },
        {
          start: STAMP_MS,
          end: STAMP_MS + 900,
          update: (p) => {
            // A white shockwave ring flat along the ground, and a dust ring rolling out under it.
            ring.clear();
            const r = easeOut(p) * 320 * u;
            ring.ellipse(rx, ry + 10 * u, r, r * 0.3).stroke({ width: 10 * (1 - p) + 2, color: 0xffffff, alpha: 1 - p });
            ring.ellipse(rx, ry + 10 * u, r * 0.7, r * 0.21).stroke({ width: 4, color: 0xffffff, alpha: 0.6 * (1 - p) });
            puffs.clear();
            const n = p * 0.9;
            for (const d of dust) {
              const x = rx + Math.cos(d.a) * d.v * n;
              const y = ry + 12 * u + Math.sin(d.a) * d.v * n * 0.3;
              puffs.circle(x, y, d.r * (0.6 + p)).fill({ color: 0xcbb99a, alpha: 0.75 * (1 - p) });
            }
            sparkG.clear();
            const s = p * 0.6;
            for (const k of sparks) {
              const x = rx + Math.cos(k.a) * k.v * s;
              const y = ry + Math.sin(k.a) * k.v * s + 500 * u * s * s;
              sparkG.circle(x, y, 3 * u * (1 - p) + 1).fill({ color: 0xffffff, alpha: 1 - p });
            }
          },
        },
        {
          start: STAMP_MS + 60,
          end: STAMP_MS + 240,
          enter: () => (word.visible = true),
          update: (p) => word.scale.set(lerp(2.2, 1, easeOutBack(p))),
        },
        {
          start: 640,
          end: 780,
          enter: () => {
            mark('title');
            title.visible = true;
          },
          update: (p) => title.scale.set(lerp(1.8, 1, easeOutBack(p))),
        },
        {
          start: 900,
          end: 1020,
          enter: () => {
            mark('line');
            sub.visible = true;
          },
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: 1650, end: STRIDE_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
