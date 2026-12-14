import { Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import type { Cue } from '../sound.ts';
import { drawBroom, GOLD, SHINE_BLUE, sparkle, SPARKLE_WHITE } from './art.ts';
import { sweepTone } from './rules.ts';

/** About two seconds, the length of the seal slam's ordinary night. */
export const SPARKLE_SWEEP_MS = 2000;
/** The broom's two strokes: left to right, then back. */
const STROKE_1 = [140, 440] as const;
const STROKE_2 = [500, 800] as const;
/** The dust left after the second stroke bursts into sparkles. */
const BURST = 800;
const KIRAN = 880;
const SPOTLESS = 1000;
const LINE = 1160;
const FADE = 1680;

/**
 * Sparkle Sweep, Clean spaces' tick: a dust cloud hangs over the row, a broom
 * blurs across it in two strokes, each wiping half the dust, and what is left
 * bursts into white sparkles. キラーン ("kiraan", the sound word for a shine)
 * pops, SPOTLESS lands, then the tick's week line: QUOTA MET on the tick that
 * meets the week, OPTIONAL EXTRA past it.
 */
export const playSparkleSweep: TickEffect = (o) => {
  const line = o.line + (o.count > 1 ? ` · ×${o.count}` : '');
  const tone = sweepTone(o.checkin);
  const cues: { cue: Cue; at: number }[] = [
    { cue: 'sweep', at: STROKE_1[0] },
    { cue: 'sweep', at: STROKE_2[0] },
    { cue: 'sparkle', at: BURST },
    { cue: 'kiran', at: KIRAN },
  ];
  if (tone === 'quota') cues.push({ cue: 'gold', at: LINE });

  return runOverlay({
    effect: 'sparkle-sweep',
    label: `${o.habit.name}: Sparkle Sweep, SPOTLESS, ${line}`,
    durationMs: SPARKLE_SWEEP_MS,
    root: o.root,
    sound: o.sound,
    cues,
    data: { tone },
    build(stage, { W, H }, shake, mark): Track[] {
      const u = Math.min(W / 360, H / 700);
      const P = { x: W / 2, y: clamp(o.target.y, H * 0.3, H * 0.72) };
      const span = W * 0.42;
      const broomLen = Math.min(W * 0.62, 260);

      const dim = new Graphics().rect(0, 0, W, H).fill(0x0a0c18);
      dim.alpha = 0;

      // The dust cloud over the row: puffs that the broom wipes away as it passes.
      const puffs = Array.from({ length: 34 }, () => ({
        x: P.x + (Math.random() * 2 - 1) * span,
        y: P.y + (Math.random() * 2 - 1) * 34 * u,
        r: (10 + Math.random() * 16) * u,
        c: [0x8a7f74, 0x6d6259, 0xa39a90][Math.floor(Math.random() * 3)]!,
        // Which stroke wipes it: the first takes half, the second the rest; the last few burst into sparkles.
        stroke: Math.random() < 0.5 ? 1 : 2,
      }));
      const dust = new Graphics();

      // The broom and its blur: ghosts of it trail behind along with speed lines.
      const broomG = new Graphics();
      drawBroom(broomG, broomLen);
      const broom = new Container();
      broom.addChild(broomG);
      broom.visible = false;
      const ghosts = Array.from({ length: 4 }, () => {
        const g = new Graphics();
        drawBroom(g, broomLen);
        const c = new Container();
        c.addChild(g);
        c.visible = false;
        return c;
      });
      const streaks = new Graphics();

      const flash = new Graphics();
      flash.alpha = 0;
      const spokes = new Graphics();
      rays(spokes, 0, 0, SHINE_BLUE, 24, 30 * u, Math.hypot(W, H));
      spokes.position.set(P.x, P.y);
      spokes.alpha = 0;
      const glitter = Array.from({ length: 44 }, (_, i) => ({
        x: P.x + (Math.random() * 2 - 1) * span * 0.9,
        y: P.y + (Math.random() * 2 - 1) * 26 * u,
        a: (i / 44) * Math.PI * 2 + Math.random() * 0.4,
        v: (60 + Math.random() * 220) * u,
        r: (4 + Math.random() * 9) * u,
        spin: (Math.random() - 0.5) * 6,
      }));
      const sparks = new Graphics();
      const glint = new Graphics();
      glint.position.set(P.x + span * 0.55, P.y - 8 * u);

      const kiran = bigText('キラーン', Math.min(W * 0.15, 60), SPARKLE_WHITE, 0x2a6bd0, Math.min(W * 0.15, 60) * 0.16, JAPANESE);
      kiran.position.set(P.x, P.y - 112 * u);
      kiran.rotation = -0.12;
      kiran.visible = false;
      // Each word pops in larger than itself, capped so its first frame stays inside the screen.
      const kiranPop = Math.min(2, Math.max(1, (W - 12) / kiran.width));
      const spotless = bigText('SPOTLESS', Math.min(W * 0.11, 44), 0xffffff, 0x1d3f7a, 7);
      spotless.position.set(P.x, P.y + 74 * u);
      spotless.visible = false;
      const spotlessPop = Math.min(1.8, Math.max(1, (W - 12) / spotless.width));
      const sub = bigText(line, Math.min(W * 0.045, 18), tone === 'quota' ? GOLD : tone === 'extra' ? SHINE_BLUE : 0xffffff, 0x000000, 4);
      sub.position.set(P.x, P.y + 116 * u);
      sub.scale.set(Math.min(1, (W * 0.92) / Math.max(1, sub.width)));
      sub.visible = false;

      stage.addChild(dim, dust, streaks, ...ghosts, broom, flash, spokes, sparks, glint, kiran, spotless, sub);

      /** The broom's head across the row: x along the stroke at p, bristles leading. */
      const stroke = (p: number, rightward: boolean) => (rightward ? lerp(-broomLen * 0.4, W + broomLen * 0.4, p) : lerp(W + broomLen * 0.4, -broomLen * 0.4, p));
      const placeBroom = (c: Container, x: number, rightward: boolean) => {
        // Bristles lead, the handle trails up and behind.
        c.position.set(x, P.y + 6 * u);
        c.rotation = rightward ? Math.PI + 0.5 : -0.5;
      };
      const wipedTo: Record<1 | 2, number> = { 1: -Infinity, 2: Infinity };
      const drawDust = (alpha: number) => {
        dust.clear();
        for (const d of puffs) {
          // A puff in a stroke's path is gone once the broom has passed it.
          if (d.stroke === 1 && d.x < wipedTo[1]) continue;
          if (d.stroke === 2 && d.x > wipedTo[2]) continue;
          dust.circle(d.x, d.y, d.r).fill({ color: d.c, alpha: 0.85 * alpha });
        }
      };

      const sweepTrack = (range: readonly [number, number], rightward: boolean, n: 1 | 2): Track => ({
        start: range[0],
        end: range[1],
        enter: () => {
          mark(`sweep-${n}`);
          broom.visible = true;
          ghosts.forEach((g) => (g.visible = true));
        },
        update: (p) => {
          const q = easeIn(p) * 0.35 + p * 0.65;
          const x = stroke(q, rightward);
          placeBroom(broom, x, rightward);
          ghosts.forEach((g, i) => {
            placeBroom(g, x + (rightward ? -1 : 1) * (i + 1) * 34 * u, rightward);
            g.alpha = 0.32 - i * 0.07;
          });
          wipedTo[n] = x;
          drawDust(1);
          streaks.clear();
          for (let i = 0; i < 7; i++) {
            const y = P.y - 40 * u + i * 13 * u;
            const head = x + (rightward ? -1 : 1) * (20 + (i % 3) * 18) * u;
            const tail = head + (rightward ? -1 : 1) * (120 + (i % 4) * 40) * u;
            streaks.moveTo(head, y).lineTo(tail, y).stroke({ width: 2.5, color: 0xffffff, alpha: 0.6 });
          }
          shake(2);
        },
        exit: () => {
          broom.visible = false;
          ghosts.forEach((g) => (g.visible = false));
          streaks.clear();
        },
      });

      return [
        { start: 0, end: 140, update: (p) => (dim.alpha = 0.55 * p) },
        { start: 0, end: STROKE_1[0], enter: () => mark('dust'), update: () => drawDust(1) },
        sweepTrack(STROKE_1, true, 1),
        sweepTrack(STROKE_2, false, 2),
        {
          start: BURST,
          end: BURST + 120,
          enter: () => {
            mark('sparkle');
            dust.clear();
            flash.clear().rect(0, 0, W, H).fill(0xffffff);
          },
          update: (p) => {
            flash.alpha = 0.75 * (1 - p);
            shake(5 * (1 - p));
          },
        },
        {
          start: BURST,
          end: 1500,
          update: (p) => {
            spokes.alpha = 0.55 * (1 - p);
            spokes.rotation = p * 0.3;
          },
        },
        {
          start: BURST,
          end: SPARKLE_SWEEP_MS,
          update: (_p, t) => {
            const n = (t - BURST) / 1000;
            sparks.clear();
            for (const s of glitter) {
              const k = easeOut(clamp(n / 0.9));
              const x = s.x + Math.cos(s.a) * s.v * k;
              const y = s.y + Math.sin(s.a) * s.v * k + 40 * u * n * n;
              const r = s.r * (0.6 + 0.4 * Math.abs(Math.sin(n * 9 + s.spin)));
              sparkle(sparks, x, y, r);
              sparks.fill({ color: SPARKLE_WHITE, alpha: clamp(1.2 - n / 1.1) });
            }
          },
        },
        {
          start: KIRAN,
          end: KIRAN + 600,
          enter: () => (kiran.visible = true),
          update: (p) => {
            kiran.scale.set(p < 0.3 ? lerp(kiranPop, 1, easeOutBack(p / 0.3)) : 1);
            glint.clear();
            const r = 46 * u * Math.sin(Math.PI * p);
            if (r > 0) {
              sparkle(glint, 0, 0, r);
              glint.fill(SPARKLE_WHITE);
              glint.rotation = p * 0.8;
            }
          },
        },
        {
          start: SPOTLESS,
          end: SPOTLESS + 160,
          enter: () => {
            mark('spotless');
            spotless.visible = true;
          },
          update: (p) => spotless.scale.set(lerp(spotlessPop, 1, easeOutBack(p))),
        },
        {
          start: LINE,
          end: LINE + 120,
          enter: () => (sub.visible = true),
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: FADE, end: SPARKLE_SWEEP_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
