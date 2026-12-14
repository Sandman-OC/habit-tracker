import { Container, Graphics } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { bigText, clamp, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import type { Cue } from '../sound.ts';
import { drawLeaper, HIGH_FIVE_HAND } from './figures.ts';

/** About two seconds, as long as the other habits' ticks. */
export const SQUAD_UP_MS = 2100;
/** When the two leaping friends' hands meet. */
export const CLAP_MS = 420;
/** The white flash of the clap, before the shockwave spreads. */
const FLASH_MS = 70;
const PINK = 0xff5fa2;
const BLUE = 0x3fc6ff;
const CONFETTI = [0xff5fa2, 0x3fc6ff, 0xffc83d, 0x7ce06a, 0xb07cff, 0xffffff];

/**
 * Squad Up, the friends habit's tick: two friend silhouettes leap in from
 * both sides of the row and high-five above it. The clap flashes white and
 * sends a white shockwave out with sparks and confetti, パァン ("paan", a
 * slap) pops at the hands, then SQUAD UP and the week's line, such as
 * QUOTA MET · 1 / 1 THIS WEEK or OPTIONAL EXTRA · 2 / 1 THIS WEEK.
 */
export const playSquadUp: TickEffect = (o) => {
  const line = o.line + (o.count > 1 ? ` · ×${o.count}` : '');
  const cues: { cue: Cue; at: number }[] = [
    { cue: 'whoosh', at: 0 },
    { cue: 'clap', at: CLAP_MS },
    { cue: 'shockwave', at: CLAP_MS },
    { cue: 'cheer', at: 640 },
  ];
  if (line.startsWith('QUOTA MET')) cues.push({ cue: 'sting', at: 840 });

  return runOverlay({
    effect: 'squad-up',
    label: `${o.habit.name}: Squad Up, ${line}`,
    durationMs: SQUAD_UP_MS,
    root: o.root,
    sound: o.sound,
    cues,
    build(stage, { W, H }, shake, mark): Track[] {
      const row = clamp(o.target.y, H * 0.34, H * 0.66);
      // The hands meet just above the row; the friends' feet hang below it, the words below them.
      const s = Math.min(0.78, (W * 0.42) / 110, (H * 0.3) / 200);
      const C = { x: W / 2, y: row - 40 };
      const reach = Math.hypot(W, H);
      const feet = C.y - HIGH_FIVE_HAND.y * s;

      const dim = new Graphics().rect(0, 0, W, H).fill(0x12060d);
      dim.alpha = 0;
      const streaks = new Graphics();
      const friends = [-1, 1].map((side) => {
        const view = new Container();
        const g = new Graphics();
        drawLeaper(g, 0x150b18, side < 0 ? PINK : BLUE);
        view.addChild(g);
        // The left friend faces right as drawn; the right one is mirrored to face it.
        view.scale.set(-side * s, s);
        return { side, view, rest: { x: C.x + side * HIGH_FIVE_HAND.x * s, y: feet } };
      });
      const flash = new Graphics();
      flash.visible = false;
      const ring = new Graphics();
      const bits = new Graphics();
      const sparks = Array.from({ length: 28 }, () => ({ a: Math.random() * Math.PI * 2, v: 220 + Math.random() * 380, r: 1.5 + Math.random() * 2.5 }));
      const confetti = Array.from({ length: 60 }, (_, i) => ({
        a: -Math.PI / 2 + (Math.random() - 0.5) * 2.6,
        v: 260 + Math.random() * 420,
        spin: (Math.random() - 0.5) * 18,
        w: 5 + Math.random() * 5,
        h: 3 + Math.random() * 3,
        c: CONFETTI[i % CONFETTI.length]!,
      }));
      const paan = bigText('パァン', Math.min(W * 0.15, 60), 0xffffff, PINK, 9, JAPANESE);
      paan.rotation = -0.12;
      paan.position.set(C.x, Math.max(H * 0.1, C.y - 80));
      paan.visible = false;
      const squadSize = Math.min(W * 0.12, 46);
      const squad = bigText('SQUAD UP', squadSize, PINK, 0x000000, 7);
      squad.rotation = -0.05;
      squad.position.set(C.x, Math.min(H - 80, feet + 44));
      squad.visible = false;
      const subY = squad.y + squadSize * 0.95;
      const sub = bigText(line, Math.min(W * 0.045, 18), 0xffffff, 0x000000, 4);
      sub.position.set(C.x, subY);
      sub.scale.set(Math.min(1, (W * 0.92) / sub.width));
      sub.alpha = 0;
      stage.addChild(dim, streaks, ring, ...friends.map((f) => f.view), bits, flash, paan, squad, sub);

      const shock = new ShockwaveFilter({ center: { x: C.x, y: C.y }, amplitude: 24, wavelength: 140, speed: 1000, brightness: 1.2, radius: -1, time: 0 });

      /** A friend's place on its leap, p from 0 off the screen's edge to 1 at the clap, with a jump's arc. */
      const leapAt = (f: (typeof friends)[number], p: number) => {
        const e = easeOut(p);
        return {
          x: lerp(f.side < 0 ? -90 * s : W + 90 * s, f.rest.x, e),
          y: lerp(feet + 160 * s, f.rest.y, e) - Math.sin(Math.PI * e) * H * 0.08,
          rot: lerp(f.side * 0.6, 0, e),
        };
      };

      return [
        { start: 0, end: 150, update: (p) => (dim.alpha = 0.62 * p) },
        {
          start: 0,
          end: CLAP_MS,
          enter: () => mark('leap'),
          update: (p) => {
            streaks.clear();
            for (const f of friends) {
              const at = leapAt(f, p);
              f.view.position.set(at.x, at.y);
              f.view.rotation = at.rot;
              // Speed lines trail each friend along its leap.
              const back = leapAt(f, Math.max(0, p - 0.25));
              for (let i = 0; i < 4; i++) {
                const dy = (i - 1.5) * 26 * s - 90 * s;
                streaks.moveTo(back.x, back.y + dy).lineTo(at.x - f.side * 30 * s, at.y + dy);
              }
            }
            streaks.stroke({ width: 3, color: 0xffffff, alpha: 0.5 });
          },
          exit: () => streaks.clear(),
        },
        // After the slap the two hold the pose, drifting a little apart and down.
        {
          start: CLAP_MS,
          end: SQUAD_UP_MS,
          update: (_p, t) => {
            const k = (t - CLAP_MS) / 1000;
            const recoil = 10 * s * Math.exp(-k * 6) * Math.sin(k * 30);
            for (const f of friends) {
              f.view.position.set(f.rest.x + f.side * (recoil + k * 8), f.rest.y + k * k * 14);
              f.view.rotation = f.side * -0.04 * k;
            }
          },
        },
        {
          start: CLAP_MS,
          end: CLAP_MS + FLASH_MS,
          enter: () => {
            mark('clap');
            flash.visible = true;
          },
          update: (p) => {
            // A white sheet and white impact lines from the hands, fading into the shockwave.
            flash.clear().rect(-40, -40, W + 80, H + 80).fill({ color: 0xffffff, alpha: 0.85 * (1 - p) });
            for (let j = 0; j < 32; j++) {
              const a = (j / 32) * Math.PI * 2;
              const w = 0.02 + (j % 3) * 0.01;
              flash
                .poly([C.x + Math.cos(a) * 40, C.y + Math.sin(a) * 40, C.x + Math.cos(a - w) * reach, C.y + Math.sin(a - w) * reach, C.x + Math.cos(a + w) * reach, C.y + Math.sin(a + w) * reach])
                .fill(0xffffff);
            }
          },
          exit: () => {
            flash.visible = false;
            mark('shockwave');
          },
        },
        { start: CLAP_MS, end: CLAP_MS + 450, update: (p) => shake(10 * (1 - p)) },
        {
          start: CLAP_MS,
          end: CLAP_MS + 800,
          enter: () => (stage.filters = [shock]),
          update: (p) => (shock.time = p * 0.8),
          exit: () => (stage.filters = []),
        },
        {
          start: CLAP_MS,
          end: CLAP_MS + 700,
          update: (p) => {
            const r = easeOut(p) * Math.max(W, H) * 0.75;
            ring.clear().circle(C.x, C.y, r).stroke({ width: lerp(18, 2, p), color: 0xffffff, alpha: 1 - p });
          },
        },
        // White sparks and confetti off the slap: the clean style, nothing else.
        {
          start: CLAP_MS,
          end: 1750,
          update: (p, t) => {
            const k = (t - CLAP_MS) / 1000;
            bits.clear();
            if (k < 0.55)
              for (const sp of sparks) {
                const d = sp.v * easeOut(k / 0.55) * 0.55;
                bits.circle(C.x + Math.cos(sp.a) * d, C.y + Math.sin(sp.a) * d, sp.r).fill({ color: 0xffffff, alpha: 1 - k / 0.55 });
              }
            for (const c of confetti) {
              const x = C.x + Math.cos(c.a) * c.v * Math.min(k, 0.35) + Math.sin(k * 5 + c.spin) * 10;
              const y = C.y + Math.sin(c.a) * c.v * Math.min(k, 0.35) + 160 * Math.max(0, k - 0.2);
              // Flipping paper: its width swings through zero as it turns.
              const cw = c.w * Math.abs(Math.cos(c.spin * k));
              bits.rect(x - cw / 2, y - c.h / 2, Math.max(1, cw), c.h).fill({ color: c.c, alpha: p < 0.8 ? 1 : (1 - p) / 0.2 });
            }
          },
        },
        {
          start: CLAP_MS + 20,
          end: CLAP_MS + 190,
          enter: () => (paan.visible = true),
          update: (p) => {
            const fit = Math.min(1, (W * 0.9) / (paan.width / paan.scale.x));
            paan.scale.set(fit * lerp(2.2, 1, easeOutBack(p)));
          },
        },
        {
          start: 640,
          end: 800,
          enter: () => {
            mark('squad');
            squad.visible = true;
          },
          update: (p) => {
            const fit = Math.min(1, (W * 0.92) / (squad.width / squad.scale.x));
            squad.scale.set(fit * lerp(1.8, 1, easeOutBack(p)));
          },
        },
        {
          start: 840,
          end: 1000,
          update: (p) => {
            sub.alpha = p;
            sub.y = subY + 10 * (1 - easeOut(p));
          },
        },
        { start: 1650, end: SQUAD_UP_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
