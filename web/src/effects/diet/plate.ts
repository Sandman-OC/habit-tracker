import { Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, JAPANESE, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { DIET_AMBER, drawChopstick, drawPlate } from './junk.ts';

/**
 * Clean Plate, the Eat within diet tick: a white plate spins down onto the
 * row, a pair of chopsticks snaps shut over it in a white flash, the plate
 * gleams with キラッ ("kira", the sound word for a glint), then the tick's
 * line, DONE TONIGHT.
 *
 * Drawn on the plan's 360 x 700 phone and scaled to the screen.
 */
export const CLEAN_PLATE_MS = 2000;
/** The plate lands on the row here. */
export const LAND_AT = 480;
/** The chopsticks close and the screen flashes white. */
export const SNAP_AT = 760;
const FLASH_END = 860;
export const GLEAM_AT = 880;
const LINE_AT = 1060;
const FADE_AT = 1650;

/** A four-pointed glint: the sparkle anime draws on a clean surface. */
function glint(g: Graphics, r: number) {
  g.poly([0, -r, r * 0.16, -r * 0.16, r, 0, r * 0.16, r * 0.16, 0, r, -r * 0.16, r * 0.16, -r, 0, -r * 0.16, -r * 0.16]).fill(0xffffff);
  return g;
}

export const playCleanPlate: TickEffect = (o) => {
  const line = o.count > 1 ? `${o.line} · ×${o.count}` : o.line;
  return runOverlay({
    effect: 'clean-plate',
    label: `${o.habit.name}: Clean Plate, ${line}`,
    durationMs: CLEAN_PLATE_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'whir', at: 0 },
      { cue: 'plop', at: LAND_AT },
      { cue: 'snap', at: SNAP_AT },
      { cue: 'kira', at: GLEAM_AT },
    ],
    build(stage: Container, { W, H }, shake, mark): Track[] {
      const u = Math.min(W / 360, H / 700);
      // The row may sit near an edge; keep the plate and the words above it on screen.
      const row = { x: W / 2, y: clamp(o.target.y, H * 0.36, H * 0.8) };
      const M = 24;
      const dim = new Graphics().rect(-M, -M, W + 2 * M, H + 2 * M).fill(0x1a0f02);
      dim.alpha = 0;

      const spokes = new Graphics();
      rays(spokes, 0, 0, DIET_AMBER, 30, 70 * u, Math.hypot(W, H));
      spokes.position.set(row.x, row.y);
      spokes.alpha = 0;

      const plate = new Container();
      const plateArt = drawPlate(new Graphics());
      // A spinning plate: a highlight running round its rim, drawn per frame.
      const spinMark = new Graphics();
      const shine = new Graphics();
      const shineMask = drawPlate(new Graphics());
      shine.mask = shineMask;
      plate.addChild(plateArt, spinMark, shine, shineMask);
      plate.position.set(row.x, -80 * u);
      plate.scale.set(1.5 * u);

      const dust = new Graphics();
      // Speed lines trailing up behind the falling plate.
      const fall = new Graphics();

      // The chopsticks: held at their thick ends to the upper right, tips reaching down over the plate.
      const sticks = new Container();
      const upper = drawChopstick(new Graphics());
      const lower = drawChopstick(new Graphics());
      sticks.addChild(upper, lower);
      const held = { x: row.x + 70 * u, y: row.y - 60 * u };
      sticks.scale.set(1.2 * u);
      sticks.rotation = Math.PI - 0.45;
      sticks.visible = false;

      const flash = new Graphics().rect(-M, -M, W + 2 * M, H + 2 * M).fill(0xffffff);
      flash.visible = false;

      const glints = [
        { x: -34, y: -10, r: 16, at: 0 },
        { x: 30, y: -4, r: 11, at: 110 },
        { x: 6, y: -16, r: 22, at: 200 },
      ].map((s) => {
        const g = glint(new Graphics(), s.r);
        g.position.set(row.x + s.x * 1.5 * u, row.y + s.y * 1.5 * u);
        g.visible = false;
        return { ...s, g };
      });

      const size = Math.min(54 * u, 62);
      const kira = bigText('キラッ', size, 0xffffff, 0x8a5200, size * 0.18, JAPANESE);
      kira.position.set(row.x + 40 * u, row.y - 110 * u);
      kira.rotation = -0.14;
      kira.visible = false;
      const sub = bigText(line, Math.min(20 * u, 24), 0xffffff, 0x3a2200, 20 * u * 0.2);
      sub.position.set(row.x, row.y - 58 * u);
      sub.scale.set(Math.min(1, (W * 0.9) / Math.max(1, sub.width)));
      sub.visible = false;

      stage.addChild(dim, spokes, fall, dust, plate, sticks, ...glints.map((s) => s.g), flash, kira, sub);

      const drawSpin = (turn: number) => {
        spinMark.clear();
        for (let i = 0; i < 3; i++) {
          const a = turn + (i * Math.PI * 2) / 3;
          spinMark.ellipse(Math.cos(a) * 50, Math.sin(a) * 18, 7, 2.6).fill({ color: DIET_AMBER, alpha: 0.75 });
        }
      };

      return [
        { start: 0, end: 160, update: (p) => (dim.alpha = 0.62 * easeOut(p)) },
        {
          // The plate spins down from above, shrinking as it drops onto the row.
          start: 0,
          end: LAND_AT,
          enter: () => mark('spin'),
          update: (p) => {
            // Falling faster as it comes, wobbling on its spin, from just above the screen's top.
            const e = p ** 1.6;
            plate.position.set(row.x, lerp(-30 * u, row.y, e));
            plate.scale.set(lerp(2.2, 1.5, e) * u, lerp(2.2, 1.5, e) * u * lerp(0.55, 1, e));
            plate.rotation = Math.sin(p * Math.PI * 4) * 0.22 * (1 - p);
            drawSpin(p * 14);
            fall.clear();
            for (let i = 0; i < 7; i++) {
              const x = row.x + (i - 3) * 22 * u;
              const top = plate.y - (60 + (i % 3) * 30) * u - 90 * u * e;
              fall.moveTo(x, top).lineTo(x, plate.y - 30 * u).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
            }
          },
          exit: () => {
            plate.rotation = 0;
            fall.clear();
          },
        },
        {
          // It lands: a squash and spring, a dust ring, a jolt.
          start: LAND_AT,
          end: SNAP_AT,
          enter: () => {
            mark('land');
            spinMark.clear();
          },
          update: (p) => {
            const k = Math.sin(p * Math.PI * 3) * (1 - p);
            plate.scale.set(1.5 * u * (1 + 0.12 * k), 1.5 * u * (1 - 0.18 * k));
            dust.clear();
            const r = lerp(70, 150, easeOut(p)) * u;
            dust.ellipse(row.x, row.y + 10 * u, r, r * 0.28).stroke({ width: 5 * u * (1 - p), color: 0xffffff, alpha: 0.8 * (1 - p) });
          },
          exit: () => dust.clear(),
        },
        { start: LAND_AT, end: LAND_AT + 200, update: (p) => shake(6 * (1 - p)) },
        {
          // The chopsticks swing in open, then snap shut.
          start: LAND_AT + 60,
          end: SNAP_AT,
          enter: () => (sticks.visible = true),
          update: (p) => {
            const open = p < 0.7 ? 0.2 : lerp(0.2, 0.015, easeIn((p - 0.7) / 0.3));
            upper.rotation = -open;
            lower.rotation = open;
            sticks.alpha = clamp(p * 4);
            const inP = easeOut(clamp(p / 0.6));
            sticks.position.set(held.x + lerp(130, 0, inP) * u, held.y - lerp(100, 0, inP) * u);
          },
        },
        {
          start: SNAP_AT,
          end: FLASH_END,
          enter: () => {
            mark('flash');
            flash.visible = true;
            spokes.alpha = 0.6;
          },
          update: (p) => (flash.alpha = 1 - easeIn(p)),
          exit: () => (flash.visible = false),
        },
        { start: SNAP_AT, end: SNAP_AT + 260, update: (p) => shake(9 * (1 - p)) },
        {
          start: SNAP_AT,
          end: CLEAN_PLATE_MS,
          update: (p) => {
            spokes.rotation = p * 0.3;
            spokes.alpha = 0.6 * (1 - easeOut(p));
          },
        },
        {
          // The chopsticks lift away after the snap.
          start: SNAP_AT + 120,
          end: SNAP_AT + 420,
          update: (p) => {
            sticks.alpha = 1 - p;
            sticks.position.set(held.x + lerp(0, 40, easeIn(p)) * u, held.y - lerp(0, 60, easeIn(p)) * u);
          },
          exit: () => (sticks.visible = false),
        },
        {
          // The gleam: a bright band sweeps across the plate, glints pop on its rim.
          start: GLEAM_AT,
          end: GLEAM_AT + 520,
          enter: () => mark('gleam'),
          update: (p, t) => {
            const x = lerp(-80, 80, easeOut(p));
            shine.clear().poly([x - 14, -30, x + 4, -30, x + 22, 30, x + 4, 30]).fill({ color: 0xffffff, alpha: 0.95 });
            for (const s of glints) {
              const q = clamp((t - GLEAM_AT - s.at) / 360);
              s.g.visible = q > 0 && q < 1;
              s.g.scale.set(Math.sin(q * Math.PI) * 1.4 * u);
              s.g.rotation = q * 0.8;
            }
          },
          exit: () => {
            shine.clear();
            for (const s of glints) s.g.visible = false;
          },
        },
        {
          start: GLEAM_AT,
          end: GLEAM_AT + 180,
          enter: () => (kira.visible = true),
          update: (p) => kira.scale.set(lerp(2, 1, easeOutBack(p))),
        },
        {
          start: LINE_AT,
          end: LINE_AT + 120,
          enter: () => (sub.visible = true),
          update: (p) => (sub.alpha = easeOut(p)),
        },
        { start: FADE_AT, end: CLEAN_PLATE_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
