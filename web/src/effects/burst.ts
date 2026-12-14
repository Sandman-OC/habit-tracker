import { Graphics, type Container } from 'pixi.js';
import { GlowFilter } from 'pixi-filters';
import { bigText, clamp, easeIn, easeOut, easeOutBack, lerp } from './kit.ts';
import { runOverlay, type Track } from './overlay.ts';
import type { Playing, TickEffect, TickEffectOptions } from './registry.ts';
import type { Sound } from './sound.ts';

/** The colour burst: about 1.3 seconds, short enough not to stand in for a habit's own effect. */
export const BURST_MS = 1300;
/** FULL CLEAR: the finisher after the fourth daily habit's effect. */
export const FULL_CLEAR_MS = 2400;

/** The scale that fits a line of text within the screen's width, at most 1. */
function fitWidth(t: { width: number }, W: number, share = 0.9): number {
  return Math.min(1, (W * share) / Math.max(1, t.width));
}

/** Spokes from (x, y) out to outer: the anime focus lines behind an impact. */
export function rays(g: Graphics, x: number, y: number, colour: number, count: number, inner: number, outer: number) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.07;
    const w = 0.025 + (i % 3) * 0.012;
    const r0 = inner * (1 + (i % 4) * 0.25);
    g.poly([x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a - w) * outer, y + Math.sin(a - w) * outer, x + Math.cos(a + w) * outer, y + Math.sin(a + w) * outer]).fill(colour);
  }
}

/**
 * The stand-in for a habit whose own effect is not built yet: a ring and
 * sparks in the habit's colour burst from its row, with its name and the
 * tick's line.
 */
export const playBurst: TickEffect = (o: TickEffectOptions) =>
  runOverlay({
    effect: 'burst',
    label: `${o.habit.name}: ${o.line}`,
    durationMs: BURST_MS,
    root: o.root,
    sound: o.sound,
    cues: [{ cue: 'burst', at: 0 }],
    build(stage: Container, { W, H }, shake): Track[] {
      const P = { x: W / 2, y: clamp(o.target.y, H * 0.3, H * 0.7) };
      const minSide = Math.min(W, H);
      const dim = new Graphics().rect(0, 0, W, H).fill(0x07040c);
      dim.alpha = 0;
      const spokes = new Graphics();
      rays(spokes, 0, 0, o.colour, 28, minSide * 0.12, Math.hypot(W, H));
      spokes.position.set(P.x, P.y);
      spokes.alpha = 0;
      const ring = new Graphics();
      const sparks = Array.from({ length: 22 }, (_, i) => {
        const g = new Graphics().circle(0, 0, 2 + (i % 4)).fill(i % 3 ? o.colour : 0xffffff);
        g.visible = false;
        const a = (i / 22) * Math.PI * 2 + Math.random() * 0.3;
        return { g, a, v: minSide * (0.35 + Math.random() * 0.45) };
      });
      const name = bigText(o.habit.name.toUpperCase(), Math.min(W * 0.1, 48), o.colour, 0x000000, 7);
      name.position.set(P.x, P.y - minSide * 0.08);
      name.alpha = 0;
      const nameFit = fitWidth(name, W);
      const sub = bigText(o.count > 1 ? `${o.line} · ×${o.count}` : o.line, Math.min(W * 0.05, 22), 0xffffff, 0x000000, 4);
      sub.position.set(P.x, P.y + minSide * 0.06);
      sub.alpha = 0;
      const subFit = fitWidth(sub, W);
      stage.addChild(dim, spokes, ring, ...sparks.map((s) => s.g), name, sub);

      return [
        { start: 0, end: 160, update: (p) => (dim.alpha = 0.55 * easeOut(p)) },
        {
          start: 0,
          end: 700,
          update: (p) => {
            spokes.alpha = 0.55 * (1 - p);
            spokes.rotation = p * 0.4;
            spokes.scale.set(lerp(0.4, 1.1, easeOut(p)));
          },
        },
        {
          start: 40,
          end: 620,
          update: (p) => {
            const r = lerp(minSide * 0.05, minSide * 0.6, easeOut(p));
            ring.clear().circle(P.x, P.y, r).stroke({ width: lerp(22, 2, p), color: o.colour, alpha: 1 - p });
          },
        },
        { start: 40, end: 260, update: (p) => shake(8 * (1 - p)) },
        {
          start: 40,
          end: 900,
          enter: () => sparks.forEach((s) => (s.g.visible = true)),
          update: (p) => {
            for (const s of sparks) {
              const d = s.v * easeOut(p);
              s.g.position.set(P.x + Math.cos(s.a) * d, P.y + Math.sin(s.a) * d + 160 * p * p);
              s.g.alpha = 1 - p;
            }
          },
          exit: () => sparks.forEach((s) => (s.g.visible = false)),
        },
        {
          start: 60,
          end: 360,
          update: (p) => {
            name.alpha = 1;
            name.scale.set(nameFit * lerp(2, 1, easeOutBack(p)));
          },
        },
        {
          start: 200,
          end: 460,
          update: (p) => {
            sub.alpha = p;
            sub.scale.set(subFit * lerp(1.4, 1, easeOut(p)));
          },
        },
        { start: BURST_MS - 300, end: BURST_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });

/**
 * FULL CLEAR: every daily habit is done tonight. Bands in each daily habit's
 * colour sweep across, a white impact flash, and the title slams down.
 */
export function playFullClear(o: { root: HTMLElement; sound: Sound; colours: number[] }): Promise<Playing> {
  return runOverlay({
    effect: 'full-clear',
    label: 'FULL CLEAR: every daily habit done tonight',
    durationMs: FULL_CLEAR_MS,
    root: o.root,
    sound: o.sound,
    cues: [{ cue: 'full-clear', at: 0 }],
    build(stage, { W, H }, shake): Track[] {
      const minSide = Math.min(W, H);
      const dim = new Graphics().rect(0, 0, W, H).fill(0x000000);
      dim.alpha = 0;
      const bandH = H / Math.max(1, o.colours.length);
      const bands = o.colours.map((c, i) => {
        const g = new Graphics().poly([0, 0, W * 1.3, 0, W * 1.1, bandH + 2, -W * 0.2, bandH + 2]).fill(c);
        g.position.set(i % 2 ? W * 1.4 : -W * 1.4, i * bandH);
        return g;
      });
      const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
      flash.alpha = 0;
      const spokes = new Graphics();
      rays(spokes, 0, 0, 0xffffff, 36, minSide * 0.2, Math.hypot(W, H));
      spokes.position.set(W / 2, H * 0.45);
      spokes.alpha = 0;
      const title = bigText('FULL CLEAR', Math.min(W * 0.14, 72), 0xffffff, 0x000000, 10);
      const titleFit = fitWidth(title, W);
      title.position.set(W / 2, H * 0.45);
      title.rotation = -0.06;
      title.alpha = 0;
      title.filters = [new GlowFilter({ distance: 18, outerStrength: 2.5, color: 0xffd23f, quality: 0.2 })];
      const sub = bigText(`ALL ${o.colours.length} DAILY HABITS DONE`, Math.min(W * 0.05, 22), 0xffd23f, 0x000000, 4);
      sub.position.set(W / 2, H * 0.45 + minSide * 0.16);
      sub.alpha = 0;
      const subFit = fitWidth(sub, W);
      stage.addChild(dim, ...bands, spokes, flash, title, sub);

      return [
        { start: 0, end: 200, update: (p) => (dim.alpha = 0.85 * p) },
        ...bands.map(
          (g, i): Track => ({
            start: i * 70,
            end: i * 70 + 320,
            update: (p) => (g.x = lerp(i % 2 ? W * 1.4 : -W * 1.4, 0, easeIn(p))),
          }),
        ),
        {
          start: 600,
          end: 1000,
          update: (p) => bands.forEach((g) => (g.alpha = 1 - p)),
        },
        // The impact frame: the bands meet, the screen goes white, then black-and-white.
        { start: 600, end: 900, update: (p) => (flash.alpha = p < 0.25 ? 1 : 1 - p) },
        { start: 600, end: 1100, update: (p) => shake(22 * (1 - p)) },
        {
          start: 640,
          end: 960,
          update: (p) => {
            title.alpha = 1;
            title.scale.set(titleFit * lerp(3.2, 1, easeOutBack(p)));
          },
        },
        {
          start: 700,
          end: FULL_CLEAR_MS - 300,
          update: (p) => {
            spokes.alpha = 0.35 * Math.sin(p * Math.PI);
            spokes.rotation = p * 0.7;
          },
        },
        {
          start: 900,
          end: 1200,
          update: (p) => {
            sub.alpha = p;
            sub.scale.set(subFit * lerp(1.5, 1, easeOut(p)));
          },
        },
        { start: FULL_CLEAR_MS - 350, end: FULL_CLEAR_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
}
