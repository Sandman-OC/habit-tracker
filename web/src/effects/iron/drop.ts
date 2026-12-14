import { Container, Graphics } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import type { Cue } from '../sound.ts';
import { crackPaths, drawBarbell, strokePaths } from './barbell.ts';
import { dropBanner, platesFor } from './rules.ts';

/** About two seconds, the length of the seal slam's ordinary night. */
export const IRON_DROP_MS = 2100;
/** When the barbell hits the row. */
const HIT = 260;
/** Two hard frames: black, then white, as in the fight's impact frames. */
const INK_FRAME_MS = 60;
const ORANGE = 0xff5a1f;
const GOLD = 0xffcc33;

/**
 * Iron Drop, the gym's check-off: a loaded barbell falls onto the gym row,
 * the screen flashes an impact frame and cracks, the row squashes under the
 * weight, ドゴォン slams in, and a tick that meets the week's quota adds QUOTA
 * MET; one past it adds BONUS ROUND over its OPTIONAL EXTRA line.
 */
export const playIronDrop: TickEffect = (o) => {
  const banner = dropBanner(o.checkin);
  // The banner already says QUOTA MET; the line underneath keeps only the count.
  const line = (banner === 'QUOTA MET' ? o.line.replace(/^QUOTA MET · /, '') : o.line) + (o.count > 1 ? ` · ×${o.count}` : '');
  const row = o.root.querySelector<HTMLElement>(`[data-testid="row-${o.habit.id}"]`);
  const cues: { cue: Cue; at: number }[] = [
    { cue: 'whoosh', at: 0 },
    { cue: 'clang', at: HIT },
    { cue: 'boom', at: HIT },
    { cue: 'crunch', at: HIT + 10 },
  ];
  if (banner) cues.push({ cue: 'sting', at: 680 });

  return runOverlay({
    effect: 'iron-drop',
    label: `Iron Drop: ${banner ? `${banner}, ` : ''}${line}`,
    durationMs: IRON_DROP_MS,
    root: o.root,
    sound: o.sound,
    cues,
    data: { banner: banner ?? '' },
    cleanup: () => row?.style.removeProperty('transform'),
    build(stage, { W, H }, shake): Track[] {
      const P = { x: W / 2, y: clamp(o.target.y, H * 0.34, H * 0.7) };
      const len = Math.min(W * 0.86, 360);
      const plates = platesFor(o.checkin.weekSeq);
      const diag = Math.hypot(W, H);

      const dim = new Graphics().rect(0, 0, W, H).fill(0x07040c);
      dim.alpha = 0;
      const lines = new Graphics();
      const dust = new Graphics();
      const cracks = crackPaths(P.x, P.y, 9, diag * 0.45);
      const crack = new Graphics();
      const sparks = Array.from({ length: 24 }, (_, i) => ({
        a: -Math.PI * (0.05 + 0.9 * Math.random()) + (i % 2 ? 0 : Math.PI * 0.1),
        v: Math.min(W, H) * (0.3 + Math.random() * 0.4),
        r: 1.5 + Math.random() * 2.5,
      }));
      const sparkG = new Graphics();
      const puffs = Array.from({ length: 22 }, () => ({ x: (Math.random() - 0.5) * len, vx: (Math.random() - 0.5) * 100, vy: -30 - Math.random() * 60, r: 6 + Math.random() * 10 }));
      const bar = new Graphics();
      const barView = new Container();
      barView.addChild(bar);
      // The impact frame is drawn, not filtered: a black or white sheet, rays, the crack and the bar's silhouette.
      const inkFrame = new Graphics();
      inkFrame.visible = false;
      const inkBar = new Graphics();
      inkBar.position.set(P.x, P.y - 4);
      inkBar.visible = false;
      const words = new Container();
      const dogon = bigText('ドゴォン', Math.min(W * 0.16, 64), ORANGE, 0x000000, 8, JAPANESE);
      dogon.rotation = -0.1;
      dogon.position.set(P.x, P.y - Math.min(H * 0.15, 125));
      dogon.visible = false;
      const sub = bigText(line, Math.min(W * 0.045, 18), 0xffffff, 0x000000, 4);
      sub.position.set(P.x, P.y - Math.min(H * 0.08, 66));
      sub.scale.set(Math.min(1, (W * 0.92) / sub.width));
      sub.alpha = 0;
      const below = P.y + 80 < H * 0.9;
      const gold = banner ? bigText(banner, Math.min(W * 0.085, 34), GOLD, 0x3a2200, 6) : null;
      if (gold) {
        gold.rotation = -0.08;
        gold.position.set(P.x, below ? P.y + 78 : P.y - Math.min(H * 0.24, 190));
        gold.visible = false;
      }
      words.addChild(dogon, sub, ...(gold ? [gold] : []));
      stage.addChild(dim, lines, crack, dust, sparkG, barView, inkFrame, inkBar, words);

      const shock = new ShockwaveFilter({ center: { x: P.x, y: P.y }, amplitude: 30, wavelength: 160, speed: 1100, brightness: 1.15, radius: -1, time: 0 });

      // Where the bar sits after it lands: it bounces twice and settles.
      const barY = (t: number) => {
        if (t < HIT) return lerp(-60, P.y - 4, easeIn(t / HIT));
        const k = t - HIT;
        return P.y - 4 - Math.abs(Math.sin(k / 90)) * Math.exp(-k / 150) * 22;
      };

      return [
        { start: 0, end: 200, update: (p) => (dim.alpha = 0.6 * easeOut(p)) },
        {
          start: 0,
          end: IRON_DROP_MS,
          update: (_p, t) => {
            const falling = t < HIT;
            const bend = falling ? -4 : 14 * Math.exp(-(t - HIT) / 160) * Math.cos((t - HIT) / 40);
            bar.clear();
            drawBarbell(bar, len, plates, bend);
            barView.position.set(P.x, barY(t));
            barView.rotation = falling ? lerp(-0.35, 0, t / HIT) : 0;
            // Speed lines trail the falling bar.
            lines.clear();
            if (falling) {
              for (let i = 0; i < 12; i++) {
                const x = P.x - len * 0.45 + (i * len * 0.9) / 11;
                const y = barY(t);
                lines.moveTo(x, y - 40 - (i % 3) * 30).lineTo(x, y - 170 - (i % 4) * 40);
              }
              lines.stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
            }
          },
        },
        // The row takes the weight: squashed flat, then wobbling back.
        {
          start: HIT,
          end: HIT + 900,
          update: (p) => {
            if (!row) return;
            const k = p * 0.9;
            const s = Math.exp(-7 * k) * Math.cos(k * 30);
            row.style.transform = `scale(${(1 + 0.08 * s).toFixed(3)}, ${(1 - 0.42 * s).toFixed(3)})`;
          },
          exit: () => row?.style.removeProperty('transform'),
        },
        { start: HIT, end: HIT + 600, update: (p) => shake(15 * (1 - p)) },
        {
          start: HIT,
          end: HIT + 800,
          enter: () => (stage.filters = [shock]),
          update: (p) => (shock.time = p * 0.8),
          exit: () => (stage.filters = []),
        },
        {
          start: HIT,
          end: HIT + INK_FRAME_MS * 2,
          enter: () => {
            inkFrame.visible = true;
            inkBar.visible = true;
          },
          update: (_p, t) => {
            const black = t < HIT + INK_FRAME_MS;
            const bg = black ? 0x000000 : 0xffffff;
            const fg = black ? 0xffffff : 0x000000;
            // Wider than the screen, so the shake never shows the dashboard at an edge.
            inkFrame.clear().rect(-40, -40, W + 80, H + 80).fill(bg);
            for (let j = 0; j < 40; j++) {
              const a = (j / 40) * Math.PI * 2 + (black ? 0 : 0.08);
              const w = 0.03 + (j % 3) * 0.012;
              inkFrame
                .poly([P.x + Math.cos(a) * 70, P.y + Math.sin(a) * 70, P.x + Math.cos(a - w) * diag, P.y + Math.sin(a - w) * diag, P.x + Math.cos(a + w) * diag, P.y + Math.sin(a + w) * diag])
                .fill(fg);
            }
            strokePaths(inkFrame, cracks, 1, 4, fg);
            inkBar.clear();
            drawBarbell(inkBar, len, plates, 14, fg);
          },
          exit: () => {
            inkFrame.visible = false;
            inkBar.visible = false;
          },
        },
        // The screen cracks from the impact point: an orange glow under black fractures.
        {
          start: HIT,
          end: IRON_DROP_MS,
          update: (_p, t) => {
            const grow = easeOut(clamp((t - HIT) / 200));
            crack.clear();
            strokePaths(crack, cracks, grow, 7, ORANGE, 0.55);
            strokePaths(crack, cracks, grow, 2.5, 0x000000);
            strokePaths(crack, cracks, grow, 1, 0xffd2bd, 0.8);
          },
        },
        {
          start: HIT,
          end: HIT + 1400,
          update: (p) => {
            const s = p * 1.4;
            dust.clear();
            for (const d of puffs) dust.circle(P.x + d.x + d.vx * s, P.y + d.vy * s, d.r * (1 + s)).fill({ color: 0xaaa5b4, alpha: 0.55 * (1 - p) });
          },
        },
        // White sparks off the iron; no blood here or in the activity.
        {
          start: HIT,
          end: HIT + 700,
          update: (p) => {
            sparkG.clear();
            for (const s of sparks) {
              const d = s.v * easeOut(p);
              sparkG.circle(P.x + Math.cos(s.a) * d, P.y + Math.sin(s.a) * d + 260 * p * p, s.r).fill({ color: 0xffffff, alpha: 1 - p });
            }
          },
        },
        {
          start: HIT,
          end: HIT + 170,
          enter: () => (dogon.visible = true),
          update: (p) => {
            const fit = Math.min(1, (W * 0.94) / (dogon.width / dogon.scale.x));
            dogon.scale.set(fit * lerp(2, 1, easeOutBack(p)));
          },
        },
        { start: 440, end: 640, update: (p) => ((sub.alpha = p), (sub.y = lerp(P.y - Math.min(H * 0.08, 66) + 10, P.y - Math.min(H * 0.08, 66), easeOut(p)))) },
        ...(gold
          ? [
              {
                start: 680,
                end: 840,
                enter: () => (gold.visible = true),
                update: (p: number) => {
                  const fit = Math.min(1, (W * 0.9) / (gold.width / gold.scale.x));
                  gold.scale.set(fit * lerp(1.8, 1, easeOutBack(p)));
                },
              },
            ]
          : []),
        { start: 1650, end: IRON_DROP_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
