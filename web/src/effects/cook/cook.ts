import { Container, Graphics, Text } from 'pixi.js';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { drawFlames, drawWok } from './art.ts';
import { GLYPHS } from './rules.ts';

/**
 * Let Him Cook, the softdev habit's tick: a wok slams down onto the row,
 * glowing code glyphs toss up out of it and flare in a burst of flame,
 * ジュワッ ("juwa", the sizzle of food hitting a hot pan), COOKING, then the
 * tick's line, DONE TONIGHT. About two seconds; a tap skips it.
 */

export const COOK_MS = 2000;
/** The wok lands on the row here: the impact frame, the sparks and the clang. */
export const COOK_SLAM_MS = 300;
const INK_FLIP_MS = 340;
const INK_END_MS = 380;
/** The glyphs reach the top of their toss and flare. */
export const COOK_FLARE_MS = 760;

const GLYPH_COLOURS = [0xd7b8ff, 0x9be8ff, 0xfff1a8, 0xffffff] as const;

export const playLetHimCook: TickEffect = (o) => {
  const line = o.line + (o.count > 1 ? ` · ×${o.count}` : '');
  return runOverlay({
    effect: 'let-him-cook',
    label: `${o.habit.name}: Let Him Cook, ${line}`,
    durationMs: COOK_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'whoosh', at: 60 },
      { cue: 'clang', at: COOK_SLAM_MS },
      { cue: 'boom', at: COOK_SLAM_MS },
      { cue: 'sizzle', at: COOK_SLAM_MS + 80 },
      { cue: 'flare', at: COOK_FLARE_MS - 60 },
      { cue: 'stamp', at: 980 },
    ],
    build(stage: Container, { W, H }, shake, mark): Track[] {
      const minSide = Math.min(W, H);
      const ww = Math.min(W * 0.62, 280);
      // The wok sits on the row, kept high enough for the toss and the words above it.
      const wy = clamp(o.target.y, H * 0.5, H - ww * 0.42);
      // Left of the middle, so the handle stays on screen.
      const wx = W / 2 - ww * 0.14;
      const reach = Math.hypot(W, H);

      const dim = new Graphics().rect(0, 0, W, H).fill(0x0b0414);
      dim.alpha = 0;
      const lines = new Graphics();
      const flames = new Graphics();
      const wok = new Graphics();
      drawWok(wok, 0, 0, ww);
      wok.position.set(wx, -ww);
      const ink = new Graphics();
      ink.visible = false;
      const sparks = new Graphics();
      const glow = new Graphics();
      const glyphLayer = new Container();

      const glyphs = Array.from({ length: 16 }, (_, i) => {
        const size = Math.round(lerp(20, 34, Math.random()) * Math.min(1.2, minSide / 393));
        const t = new Text({
          text: GLYPHS[i % GLYPHS.length]!,
          style: { fontFamily: 'Menlo, Consolas, "Courier New", monospace', fontSize: size, fontWeight: '700', fill: GLYPH_COLOURS[i % GLYPH_COLOURS.length]!, stroke: { color: 0x2a0b55, width: 4, join: 'round' } },
        });
        t.anchor.set(0.5);
        t.visible = false;
        glyphLayer.addChild(t);
        // Fanned up out of the wok, the middle ones highest.
        const a = -Math.PI / 2 + (i / 15 - 0.5) * 1.0 + (Math.random() - 0.5) * 0.15;
        const v = lerp(480, 640, Math.random()) * Math.min(1.2, H / 700);
        return { t, a, v, spin: (Math.random() - 0.5) * 4, x0: wx + (Math.random() - 0.5) * ww * 0.5 };
      });
      const sparkList = Array.from({ length: 36 }, () => ({ a: -Math.PI * Math.random(), v: lerp(220, 560, Math.random()), r: lerp(1.5, 3, Math.random()) }));

      const wordSize = Math.min(64, W * 0.16);
      const word = bigText('ジュワッ', wordSize, 0xffffff, 0x6a1fd0, wordSize * 0.18, JAPANESE);
      const wordY = Math.max(wordSize * 0.8, wy - Math.min(H * 0.48, 340));
      word.position.set(W / 2, wordY);
      word.rotation = -0.1;
      word.visible = false;
      const cookSize = Math.min(40, W * 0.1);
      const cooking = bigText('COOKING', cookSize, 0xffd34d, 0x3a0d6b, cookSize * 0.2);
      cooking.position.set(W / 2, wordY + wordSize * 0.95);
      cooking.visible = false;
      const sub = bigText(line, Math.min(20, W * 0.05), 0xffffff, 0x3a0d6b, 5);
      sub.position.set(W / 2, cooking.y + cookSize * 0.95);
      sub.scale.set(Math.min(1, (W * 0.9) / Math.max(1, sub.width)));
      sub.visible = false;

      stage.addChild(dim, lines, flames, glow, glyphLayer, wok, ink, sparks, word, cooking, sub);

      return [
        { start: 0, end: 160, update: (p) => (dim.alpha = 0.72 * p) },
        {
          start: 0,
          end: COOK_SLAM_MS,
          enter: () => mark('drop'),
          update: (p) => {
            const y = lerp(-ww * 0.6, wy, easeIn(p));
            wok.position.set(wx, y);
            wok.rotation = lerp(-0.35, 0, p);
            // Speed lines above the falling wok.
            lines.clear();
            for (let i = 0; i < 10; i++) {
              const x = wx + (i / 9 - 0.5) * ww;
              lines.moveTo(x, y - ww * 0.1 - (i % 3) * 18).lineTo(x, y - ww * 0.6 - (i % 4) * 30);
            }
            lines.stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
          },
          exit: () => {
            lines.clear();
            wok.position.set(wx, wy);
            wok.rotation = 0;
          },
        },
        {
          start: COOK_SLAM_MS,
          end: INK_END_MS,
          enter: () => (ink.visible = true),
          update: (_p, t) => {
            const dark = t < INK_FLIP_MS;
            mark(dark ? 'impact-black' : 'impact-white');
            const bg = dark ? 0x000000 : 0xffffff;
            const fg = dark ? 0xffffff : 0x000000;
            ink.clear().rect(0, 0, W, H).fill(bg);
            for (let i = 0; i < 32; i++) {
              const a = (i / 32) * Math.PI * 2 + (i % 2) * 0.05;
              const w = 0.02 + (i % 3) * 0.01;
              const r0 = ww * 0.6;
              ink.poly([wx + Math.cos(a) * r0, wy + Math.sin(a) * r0, wx + Math.cos(a - w) * reach, wy + Math.sin(a - w) * reach, wx + Math.cos(a + w) * reach, wy + Math.sin(a + w) * reach]).fill(fg);
            }
            // The wok's silhouette in the impact frame.
            ink.moveTo(wx - ww / 2, wy).bezierCurveTo(wx - ww * 0.42, wy + ww * 0.38, wx + ww * 0.42, wy + ww * 0.38, wx + ww / 2, wy).closePath().fill(fg);
            ink.rect(wx + ww * 0.5, wy - ww * 0.02, ww * 0.32, ww * 0.045).fill(fg);
          },
          exit: () => (ink.visible = false),
        },
        { start: COOK_SLAM_MS, end: 800, update: (p) => shake(11 * (1 - p)) },
        {
          // White sparks off the slam: clean, as chosen for every effect.
          start: INK_END_MS,
          end: 1100,
          update: (p) => {
            const n = p * 0.72;
            sparks.clear();
            for (const s of sparkList) {
              const x = wx + Math.cos(s.a) * s.v * n;
              const y = wy + Math.sin(s.a) * s.v * n + 700 * n * n;
              sparks.circle(x, y, s.r).fill({ color: 0xffffff, alpha: 1 - p });
            }
          },
        },
        {
          // The burner, steady from the slam, roaring up at the flare.
          start: COOK_SLAM_MS,
          end: COOK_MS,
          update: (_p, t) => {
            const flare = t < COOK_FLARE_MS ? 1 : 1 + 1.4 * Math.max(0, 1 - (t - COOK_FLARE_MS) / 450);
            flames.clear();
            drawFlames(flames, wx, wy, ww, t / 1000, flare);
          },
        },
        {
          start: INK_END_MS,
          end: 1500,
          enter: () => {
            mark('toss');
            for (const g of glyphs) g.t.visible = true;
          },
          update: (_p, t) => {
            const n = (t - INK_END_MS) / 1000;
            const f = t >= COOK_FLARE_MS ? Math.max(0, 1 - (t - COOK_FLARE_MS) / 500) : 0;
            glow.clear();
            for (const g of glyphs) {
              const x = g.x0 + Math.cos(g.a) * g.v * n;
              const y = wy - ww * 0.05 + Math.sin(g.a) * g.v * n + 700 * n * n;
              g.t.position.set(x, y);
              g.t.rotation = g.spin * n;
              g.t.scale.set(1 + f * 0.6);
              g.t.alpha = t > 1250 ? clamp(1 - (t - 1250) / 250) : 1;
              if (f > 0) glow.circle(x, y, 18 * (1 + f)).fill({ color: 0xd7b8ff, alpha: 0.25 * f });
            }
          },
          exit: () => {
            glow.clear();
            for (const g of glyphs) g.t.visible = false;
          },
        },
        {
          start: COOK_FLARE_MS,
          end: COOK_FLARE_MS + 180,
          enter: () => {
            word.visible = true;
            mark('flare');
          },
          update: (p) => word.scale.set(lerp(2.2, 1, easeOutBack(p))),
        },
        {
          start: 980,
          end: 1120,
          enter: () => {
            cooking.visible = true;
            mark('cooking');
          },
          update: (p) => cooking.scale.set(lerp(1.8, 1, easeOutBack(p))),
        },
        {
          start: 1220,
          end: 1340,
          enter: () => {
            sub.visible = true;
            mark('done');
          },
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: 1650, end: COOK_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
