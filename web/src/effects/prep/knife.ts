import { Container, Graphics } from 'pixi.js';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import type { Cue } from '../sound.ts';
import { drawCarrot, drawKnife, drawMealBox, drawOnion, drawSlice, ONION_FLESH, CARROT, PREP_GREEN } from './draw.ts';

/** About two seconds, as every checklist effect. */
export const KNIFE_RUSH_MS = 2100;
/** When each of the five cuts lands. */
export const CUTS = [200, 290, 380, 470, 560] as const;
const CUT_MS = 70;
/** The vegetables burst into slices just after the last cut. */
const BURST = 620;
/** The box's lid slams shut on the slices. */
const LID = 1180;
const SLICES = 34;

/**
 * Knife Rush, food prep's check-off: a chef's knife blurs across the row in
 * five cuts, a carrot and an onion burst into paper-thin slices that drop into
 * a meal box, its lid slams, トントン ("ton ton", a knife on a board) and
 * PREPPED, then the tick's week line from tickLine(): QUOTA MET on the tick
 * that meets the quota, OPTIONAL EXTRA past it.
 */
export const playKnifeRush: TickEffect = (o) => {
  const line = o.line + (o.count > 1 ? ` · ×${o.count}` : '');
  const cues: { cue: Cue; at: number }[] = [{ cue: 'whoosh', at: 0 }];
  for (const at of CUTS) cues.push({ cue: 'shing', at: at - 40 }, { cue: 'chop', at });
  cues.push({ cue: 'rustle', at: BURST }, { cue: 'lid', at: LID }, { cue: 'stamp', at: LID + 20 });
  if (/^(QUOTA MET|OPTIONAL EXTRA)/.test(line)) cues.push({ cue: 'sting', at: LID + 200 });

  return runOverlay({
    effect: 'knife-rush',
    label: `Knife Rush: PREPPED, ${line}`,
    durationMs: KNIFE_RUSH_MS,
    root: o.root,
    sound: o.sound,
    cues,
    data: { line },
    build(stage, { W, H }, shake, mark): Track[] {
      const P = { x: W / 2, y: clamp(o.target.y, H * 0.3, H * 0.68) };
      const knifeLen = Math.min(W * 0.5, 200);
      const vegSize = Math.min(W * 0.11, 46);
      const boxW = Math.min(W * 0.5, 200);
      const boxY = P.y + Math.min(H * 0.26, 200);

      const dim = new Graphics().rect(-40, -40, W + 80, H + 80).fill(0x07040c);
      dim.alpha = 0;
      const slashes = new Graphics();
      const carrot = new Graphics();
      drawCarrot(carrot, vegSize);
      carrot.position.set(P.x - vegSize * 0.9, P.y);
      carrot.rotation = -0.15;
      const onion = new Graphics();
      drawOnion(onion, vegSize * 1.1);
      onion.position.set(P.x + vegSize * 1.1, P.y);
      const vegs = new Container();
      vegs.addChild(carrot, onion);
      vegs.scale.set(0);
      vegs.pivot.set(P.x, P.y);
      vegs.position.set(P.x, P.y);
      const box = new Graphics();
      box.position.set(P.x, H + boxW);
      const slicesG = new Graphics();
      const sparks = new Graphics();
      const puff = new Graphics();
      const knife = new Graphics();
      drawKnife(knife, knifeLen);
      knife.visible = false;
      const words = new Container();
      const tonton = bigText('トントン', Math.min(W * 0.11, 44), 0xffffff, 0x000000, 6, JAPANESE);
      tonton.position.set(P.x, P.y - Math.min(H * 0.13, 105));
      tonton.rotation = -0.08;
      tonton.visible = false;
      const prepped = bigText('PREPPED', Math.min(W * 0.14, 58), PREP_GREEN, 0x0b2200, 8);
      prepped.position.set(P.x, P.y - Math.min(H * 0.14, 110));
      prepped.rotation = -0.06;
      prepped.visible = false;
      const sub = bigText(line, Math.min(W * 0.045, 18), 0xffffff, 0x000000, 4);
      sub.position.set(P.x, P.y - Math.min(H * 0.06, 50));
      sub.scale.set(Math.min(1, (W * 0.92) / sub.width));
      sub.alpha = 0;
      words.addChild(tonton, prepped, sub);
      stage.addChild(dim, puff, box, vegs, slicesG, slashes, sparks, knife, words);

      // Each cut sweeps across the row at its own slant, alternating direction.
      const cutPath = (i: number) => {
        const dir = i % 2 ? -1 : 1;
        const slant = (i % 3) * 0.12 - 0.12;
        const half = Math.min(W * 0.48, 220);
        return {
          from: { x: P.x - dir * half, y: P.y - 26 + slant * half },
          to: { x: P.x + dir * half, y: P.y + 16 - slant * half },
          dir,
        };
      };
      const spark = Array.from({ length: 5 * 8 }, () => ({ a: Math.random() * Math.PI * 2, v: 60 + Math.random() * 160, r: 1.2 + Math.random() * 2 }));
      // Slices start where the vegetables were and fall into the box: half carrot discs, half onion rings.
      const slices = Array.from({ length: SLICES }, (_, i) => {
        const fromCarrot = i % 2 === 0;
        return {
          x0: (fromCarrot ? P.x - vegSize * 0.9 : P.x + vegSize * 1.1) + (Math.random() - 0.5) * vegSize,
          y0: P.y + (Math.random() - 0.5) * vegSize * 0.6,
          vx: (Math.random() - 0.5) * 300,
          up: 120 + Math.random() * 160,
          x1: P.x + (Math.random() - 0.5) * boxW * 0.7,
          r: vegSize * (fromCarrot ? 0.2 : 0.26) * (0.8 + Math.random() * 0.4),
          colour: fromCarrot ? CARROT : ONION_FLESH,
          spin: 2 + Math.random() * 4,
          rot: Math.random() * Math.PI,
          delay: Math.random() * 120,
        };
      });
      const lidAt = (t: number) => (t < LID - 60 ? 0 : easeIn(clamp((t - (LID - 60)) / 60)));

      const tracks: Track[] = [
        { start: 0, end: 180, update: (p) => (dim.alpha = 0.62 * easeOut(p)) },
        { start: 0, end: 170, update: (p) => vegs.scale.set(easeOutBack(p)) },
        // The box rises from the bottom to wait under the row, then lands its lid.
        {
          start: 380,
          end: KNIFE_RUSH_MS,
          update: (_p, t) => {
            const rise = easeOut(clamp((t - 380) / 220));
            box.y = lerp(H + boxW, boxY, rise) + (t > LID ? Math.exp(-(t - LID) / 80) * Math.sin((t - LID) / 25) * 6 : 0);
            const filled = clamp((t - BURST - 200) / 400);
            box.clear();
            drawMealBox(box, boxW, lidAt(t), false, filled);
          },
        },
        ...CUTS.map(
          (at, i): Track => ({
            start: at - CUT_MS,
            end: at + 10,
            enter: () => {
              knife.visible = true;
              mark(`cut-${i + 1}`);
            },
            update: (p) => {
              const { from, to, dir } = cutPath(i);
              const q = easeIn(p);
              knife.position.set(lerp(from.x, to.x, q), lerp(from.y, to.y, q));
              knife.scale.x = dir;
              // The knife is flipped for leftward cuts, so its slant is mirrored too.
              knife.rotation = Math.atan2(to.y - from.y, Math.abs(to.x - from.x)) * dir;
            },
            exit: () => {
              if (i === CUTS.length - 1) knife.visible = false;
            },
          }),
        ),
        // The blur: each cut leaves a white slash that thins out, with sparks off the blade.
        {
          start: CUTS[0] - CUT_MS,
          end: BURST + 260,
          update: (_p, t) => {
            slashes.clear();
            sparks.clear();
            CUTS.forEach((at, i) => {
              const age = t - at;
              if (t < at - CUT_MS || age > 260) return;
              const { from, to } = cutPath(i);
              const head = clamp((t - (at - CUT_MS)) / CUT_MS);
              const tail = clamp(age / 200);
              const x0 = lerp(from.x, to.x, tail);
              const y0 = lerp(from.y, to.y, tail);
              const x1 = lerp(from.x, to.x, easeIn(head));
              const y1 = lerp(from.y, to.y, easeIn(head));
              const fade = 1 - clamp(age / 260);
              slashes.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 10 * fade + 2, color: 0xffffff, alpha: 0.35 * fade + 0.1 });
              slashes.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: 3, color: 0xffffff, alpha: fade });
              if (age >= 0 && age < 220) {
                const p = age / 220;
                for (let k = 0; k < 8; k++) {
                  const s = spark[i * 8 + k]!;
                  sparks.circle(P.x + Math.cos(s.a) * s.v * easeOut(p), P.y + Math.sin(s.a) * s.v * easeOut(p), s.r).fill({ color: 0xffffff, alpha: 1 - p });
                }
              }
            });
          },
        },
        // Each cut nudges the vegetables, a little shake per chop.
        ...CUTS.map(
          (at): Track => ({
            start: at,
            end: at + 80,
            update: (p) => {
              shake(4 * (1 - p));
              carrot.y = P.y + Math.sin(p * Math.PI) * -4;
              onion.y = P.y + Math.sin(p * Math.PI) * -5;
            },
          }),
        ),
        {
          start: CUTS[1],
          end: CUTS[1] + 140,
          enter: () => (tonton.visible = true),
          update: (p) => tonton.scale.set(Math.min(1, (W * 0.8) / (tonton.width / tonton.scale.x)) * lerp(1.6, 1, easeOutBack(p))),
        },
        {
          start: BURST,
          end: LID,
          enter: () => {
            vegs.visible = false;
            mark('burst');
          },
          update: (_p, t) => {
            slicesG.clear();
            for (const s of slices) {
              const k = clamp((t - BURST - s.delay) / (LID - 80 - BURST - s.delay));
              if (k <= 0) {
                drawSlice(slicesG, s.x0, s.y0, s.r, 0, s.rot, s.colour);
                continue;
              }
              // Up and out, then down into the open box.
              const x = lerp(s.x0 + s.vx * 0.25, s.x1, easeIn(k));
              const y = lerp(s.y0, box.y - boxW * 0.35, easeIn(k)) - s.up * Math.sin(k * Math.PI) * (1 - k * 0.4);
              drawSlice(slicesG, x, y, s.r, k * s.spin, s.rot + k * s.spin, s.colour, k > 0.95 ? (1 - k) * 20 : 1);
            }
          },
          exit: () => slicesG.clear(),
        },
        {
          start: LID,
          end: LID + 260,
          enter: () => {
            mark('lid');
            tonton.visible = false;
          },
          update: (p) => {
            shake(9 * (1 - p));
            // A white ring puffs out from under the lid as it slams.
            const top = box.y - boxW * 0.5;
            puff.clear().ellipse(P.x, top, boxW * (0.55 + 0.6 * easeOut(p)), boxW * (0.12 + 0.15 * easeOut(p))).stroke({ width: 8 * (1 - p) + 1, color: 0xffffff, alpha: 1 - p });
          },
          exit: () => puff.clear(),
        },
        {
          start: LID + 20,
          end: LID + 190,
          enter: () => {
            prepped.visible = true;
            mark('prepped');
          },
          update: (p) => prepped.scale.set(Math.min(1, (W * 0.9) / (prepped.width / prepped.scale.x)) * lerp(2, 1, easeOutBack(p))),
        },
        { start: LID + 200, end: LID + 400, update: (p) => ((sub.alpha = p), (sub.y = lerp(P.y - Math.min(H * 0.06, 50) + 10, P.y - Math.min(H * 0.06, 50), easeOut(p)))) },
        { start: KNIFE_RUSH_MS - 320, end: KNIFE_RUSH_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
      return tracks;
    },
  });
};
