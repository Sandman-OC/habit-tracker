import { Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { crescent } from './moon.ts';
import { chargePercent } from './rules.ts';

/**
 * Full Recharge, the sleep habit's tick: the screen dims to night blue, a
 * crescent moon drops onto the row, a battery above it fills to full and
 * flashes as it powers up, and FULLY RESTED slams in over the tick's line.
 *
 * Drawn on the plan's 360 x 700 phone and scaled to the screen; about 2 seconds.
 */

export const RECHARGE_MS = 2000;
const MOON_LAND_MS = 620;
const CHARGE_START_MS = 700;
export const RECHARGE_FLASH_MS = 1300;
const NIGHT = 0x0b1240;
const MOONLIGHT = 0xfff4c8;
const FULL_GREEN = 0x5dffa0;

/** The battery's fill colour as it charges: red when low, amber, then green. */
function chargeColour(pct: number) {
  return pct < 25 ? 0xff5a4a : pct < 60 ? 0xffc23a : FULL_GREEN;
}

export const playFullRecharge: TickEffect = (o) => {
  const line = o.line + (o.count > 1 ? ` · ×${o.count}` : '');
  return runOverlay({
    effect: 'full-recharge',
    label: `${o.habit.name}: Full Recharge, FULLY RESTED, ${line}`,
    durationMs: RECHARGE_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'hush', at: 0 },
      { cue: 'moon', at: MOON_LAND_MS - 40 },
      { cue: 'charge', at: CHARGE_START_MS },
      { cue: 'power-up', at: RECHARGE_FLASH_MS },
    ],
    build(stage: Container, { W, H }, shake, mark): Track[] {
      const u = Math.min(W / 360, H / 700);
      // The row the moon lands on, low enough for the battery and the words above it.
      const ry = clamp(o.target.y, H * 0.46, H * 0.82);
      const rx = W / 2;
      const batteryY = ry - 130 * u;
      const wordsY = ry - 225 * u;

      const dim = new Graphics().rect(-20, -20, W + 40, H + 40).fill(NIGHT);
      dim.alpha = 0;
      const stars = new Graphics();
      const starDots = Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H * 0.9, r: (0.8 + (i % 3) * 0.7) * u, phase: Math.random() * 6 }));

      const moon = new Container();
      const glow = new Graphics();
      for (let i = 4; i >= 1; i--) glow.circle(0, 0, 34 * u + i * 10 * u).fill({ color: MOONLIGHT, alpha: 0.05 });
      const moonBody = new Graphics();
      crescent(moonBody, 34 * u, MOONLIGHT);
      moon.addChild(glow, moonBody);
      moon.rotation = -0.35;
      moon.visible = false;

      const zs = Array.from({ length: 3 }, (_, i) => {
        const z = bigText('Z', (16 + i * 6) * u, 0xdfe4ff, NIGHT, 3 * u);
        z.visible = false;
        return z;
      });

      const battery = new Container();
      battery.position.set(rx, batteryY);
      const bw = 168 * u;
      const bh = 64 * u;
      const shell = new Graphics()
        .roundRect(-bw / 2, -bh / 2, bw, bh, 12 * u)
        .fill({ color: 0x050816, alpha: 0.85 })
        .stroke({ width: 5 * u, color: 0xffffff })
        .roundRect(bw / 2 + 3 * u, -bh / 5, 10 * u, (bh * 2) / 5, 3 * u)
        .fill(0xffffff);
      const cells = new Graphics();
      const pct = bigText('0%', 22 * u, 0xffffff, 0x000000, 4 * u);
      battery.addChild(shell, cells, pct);
      battery.visible = false;

      const flash = new Graphics().rect(-20, -20, W + 40, H + 40).fill(0xffffff);
      flash.visible = false;
      const burst = new Graphics();
      const sparks = Array.from({ length: 34 }, () => ({ a: Math.random() * Math.PI * 2, v: (180 + Math.random() * 380) * u, r: (2 + Math.random() * 3.5) * u }));

      const word = bigText('FULLY RESTED', Math.min(40 * u, 46), 0xffffff, 0x2a2f9a, Math.min(40 * u, 46) * 0.16);
      word.position.set(rx, wordsY);
      word.rotation = -0.06;
      word.scale.set(Math.min(1, (W * 0.92) / Math.max(1, word.width)));
      const wordScale = word.scale.x;
      word.visible = false;
      const sub = bigText(line, Math.min(17 * u, 20), 0xdfe4ff, NIGHT, 5 * u);
      sub.position.set(rx, wordsY + 44 * u);
      sub.scale.set(Math.min(1, (W * 0.9) / Math.max(1, sub.width)));
      sub.visible = false;

      stage.addChild(dim, stars, burst, battery, moon, ...zs, flash, word, sub);

      const drawCells = (p: number) => {
        const value = chargePercent(p);
        cells.clear();
        const pad = 7 * u;
        const n = 5;
        const gap = 4 * u;
        const cw = (bw - pad * 2 - gap * (n - 1)) / n;
        const lit = (value / 100) * n;
        for (let i = 0; i < n; i++) {
          const k = clamp(lit - i);
          if (k <= 0) continue;
          cells.roundRect(-bw / 2 + pad + i * (cw + gap), -bh / 2 + pad, cw * k, bh - pad * 2, 4 * u).fill(chargeColour(value));
        }
        pct.text = `${value}%`;
      };

      return [
        {
          start: 0,
          end: 320,
          enter: () => mark('dusk'),
          update: (p) => (dim.alpha = 0.86 * easeOut(p)),
        },
        {
          start: 0,
          end: RECHARGE_MS,
          update: (_p, t) => {
            stars.clear();
            const a = clamp(t / 400);
            for (const s of starDots) stars.circle(s.x, s.y, s.r).fill({ color: 0xffffff, alpha: a * (0.35 + 0.65 * Math.abs(Math.sin(s.phase + t / 260))) });
          },
        },
        {
          start: 140,
          end: MOON_LAND_MS,
          enter: () => {
            mark('moon');
            moon.visible = true;
          },
          update: (p) => {
            moon.position.set(rx, lerp(-60 * u, ry - 12 * u, easeIn(p)));
            moon.rotation = lerp(-0.9, -0.35, p);
          },
        },
        {
          start: MOON_LAND_MS,
          end: MOON_LAND_MS + 260,
          update: (p) => {
            // It lands soft: a squash that settles back, as on a pillow.
            const k = Math.sin(p * Math.PI) * (1 - p);
            moon.scale.set(1 + 0.25 * k, 1 - 0.3 * k);
            shake(4 * (1 - p));
          },
        },
        {
          start: MOON_LAND_MS,
          end: RECHARGE_FLASH_MS,
          enter: () => zs.forEach((z) => (z.visible = true)),
          update: (p) => {
            zs.forEach((z, i) => {
              const q = clamp(p * 1.4 - i * 0.2);
              z.position.set(rx + (30 + i * 16 + Math.sin(q * 6) * 6) * u, ry - (20 + q * 70 + i * 10) * u);
              z.alpha = Math.sin(q * Math.PI);
            });
          },
          exit: () => zs.forEach((z) => (z.visible = false)),
        },
        {
          start: CHARGE_START_MS - 80,
          end: CHARGE_START_MS + 60,
          enter: () => {
            battery.visible = true;
            drawCells(0);
          },
          update: (p) => battery.scale.set(lerp(0.4, 1, easeOutBack(p))),
        },
        {
          start: CHARGE_START_MS,
          end: RECHARGE_FLASH_MS,
          enter: () => mark('charge'),
          update: (p) => drawCells(p),
        },
        {
          start: RECHARGE_FLASH_MS,
          end: RECHARGE_FLASH_MS + 300,
          enter: () => {
            mark('flash');
            drawCells(1);
            flash.visible = true;
          },
          update: (p) => {
            flash.alpha = 0.95 * (1 - p);
            battery.scale.set(1 + 0.18 * Math.sin(p * Math.PI));
            shake(7 * (1 - p));
          },
          exit: () => (flash.visible = false),
        },
        {
          start: RECHARGE_FLASH_MS,
          end: RECHARGE_MS,
          update: (_p, t) => {
            const n = (t - RECHARGE_FLASH_MS) / 1000;
            burst.clear();
            if (n < 0.35) rays(burst, rx, batteryY, 0xffffff, 28, 90 * u, Math.hypot(W, H) * (0.4 + n * 2));
            burst.alpha = n < 0.35 ? 0.5 * (1 - n / 0.35) : 1;
            for (const s of sparks) {
              const x = rx + Math.cos(s.a) * s.v * n;
              const y = batteryY + Math.sin(s.a) * s.v * n + 300 * u * n * n;
              burst.poly([x, y - s.r * 2, x + s.r, y, x, y + s.r * 2, x - s.r, y]).fill({ color: 0xffffff, alpha: clamp(1.2 - n * 1.4) });
            }
          },
        },
        {
          start: RECHARGE_FLASH_MS + 60,
          end: RECHARGE_FLASH_MS + 220,
          enter: () => (word.visible = true),
          update: (p) => word.scale.set(wordScale * lerp(2.2, 1, easeOutBack(p))),
          exit: () => mark('rested'),
        },
        {
          start: RECHARGE_FLASH_MS + 180,
          end: RECHARGE_FLASH_MS + 300,
          enter: () => (sub.visible = true),
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: 1720, end: RECHARGE_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
