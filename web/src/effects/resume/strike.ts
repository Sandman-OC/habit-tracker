import { Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, lerp } from '../kit.ts';
import { runOverlay, type Track } from '../overlay.ts';
import type { TickEffect } from '../registry.ts';
import { drawResume, drawStar, GOLD, JOBS_GREEN } from './paper.ts';

/**
 * Résumé Strike, the job applications tick: a résumé pops up over the row,
 * folds into a paper shuriken, arcs up the screen and sticks with a
 * black-and-white impact frame, cracks and a spray of paper scraps, and a
 * red stamp slams down: SENT, or EXTRA once the week's quota was already met.
 * The tick that meets the quota adds WEEK CLEARED.
 *
 * Times are the plan preview's, in milliseconds from the tap.
 */
export const RESUME_STRIKE_MS = 2300;
const FOLD_AT = 400;
const FLY_AT = 520;
export const IMPACT_AT = 860;
const INVERT_AT = 890;
export const STAMP_AT = 920;
const LINE_AT = 1050;
export const CLEARED_AT = 1250;
const FADE_AT = 1850;

/** Six jagged cracks out from the impact, each a few 16-unit steps in a wandering direction. */
function cracks(n: number): number[][] {
  return Array.from({ length: n }, (_, i) => {
    let a = ((i + 0.5) / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.36;
    let x = 0;
    let y = 0;
    const pts = [0, 0];
    const len = 30 + Math.random() * 40;
    for (let d = 0; d < len; d += 12 + Math.random() * 10) {
      a += (Math.random() - 0.5) * 0.9;
      x += Math.cos(a) * 16;
      y += Math.sin(a) * 16;
      pts.push(x, y);
    }
    return pts;
  });
}

function stamp(word: string, s: number): Container {
  const c = new Container();
  const frame = new Graphics()
    .roundRect(-96, -34, 192, 68, 10)
    .stroke({ width: 6, color: 0xff2e4d })
    .roundRect(-88, -26, 176, 52, 6)
    .stroke({ width: 2, color: 0xff2e4d });
  const text = bigText(word, word.length > 5 ? 32 : 40, 0xff2e4d, 0x000000, 0);
  text.y = 2;
  c.addChild(frame, text);
  c.rotation = -0.18;
  c.scale.set(s);
  return c;
}

export const playResumeStrike: TickEffect = (o) => {
  const c = o.checkin;
  const extra = c.extra;
  const cleared = c.period === 'week' && !extra && c.weekSeq === c.targetCount;
  const word = extra ? 'EXTRA' : 'SENT';
  const line = o.count > 1 ? `${o.line} · ×${o.count}` : o.line;
  return runOverlay({
    effect: 'resume-strike',
    label: `Résumé Strike: ${word}. ${line}${cleared ? '. WEEK CLEARED' : ''}`,
    durationMs: RESUME_STRIKE_MS,
    root: o.root,
    sound: o.sound,
    cues: [
      { cue: 'rustle', at: 0 },
      { cue: 'fling', at: FLY_AT },
      { cue: 'thunk', at: IMPACT_AT },
      { cue: 'stamp', at: STAMP_AT },
      ...(cleared ? [{ cue: 'gold' as const, at: CLEARED_AT }] : []),
    ],
    build(stage, { W, H }, shake): Track[] {
      // The plan drew a 360 x 700 phone; sizes scale with the screen, positions follow it.
      const u = Math.min(W / 360, H / 700);
      // The row may sit below the fold; keep the résumé and the stamp on screen.
      const row = { x: o.target.x, y: clamp(o.target.y, H * 0.35, H * 0.85) };
      const from = { x: row.x, y: row.y - 40 * u };
      const hit = { x: W / 2, y: H * 0.2 };

      // Full-screen fills run past the edges so the shake never shows a strip of the page behind them.
      const M = 24;
      const dim = new Graphics().rect(-M, -M, W + 2 * M, H + 2 * M).fill(0x001610);
      dim.alpha = 0;
      const page = drawResume(new Graphics());
      page.position.set(from.x, from.y);
      const trail = new Graphics();
      const star = drawStar(new Graphics());
      star.visible = false;

      // The impact frame: black with white spokes, then its negative.
      const frame = new Container();
      const inkFrame = (ground: number, ink: number) => {
        const f = new Graphics().rect(-M, -M, W + 2 * M, H + 2 * M).fill(ground);
        rays(f, hit.x, hit.y, ink, 30, 40 * u, Math.hypot(W, H));
        const s = drawStar(new Graphics(), { silhouette: ink });
        s.position.set(hit.x, hit.y);
        s.scale.set(1.3 * u);
        s.rotation = 0.4;
        f.addChild(s);
        return f;
      };
      const frameBlack = inkFrame(0x000000, 0xffffff);
      const frameWhite = inkFrame(0xffffff, 0x000000);
      frame.addChild(frameBlack, frameWhite);
      frame.visible = false;

      const crackLines = new Graphics();
      for (const pts of cracks(6)) {
        const scaled = pts.map((v, i) => (i % 2 ? hit.y : hit.x) + v * u);
        crackLines.poly(scaled, false).stroke({ width: 4, color: JOBS_GREEN, join: 'round' });
        crackLines.poly(scaled, false).stroke({ width: 2, color: 0x0b0710, join: 'round' });
      }
      crackLines.visible = false;

      const scraps = Array.from({ length: 34 }, () => {
        const r = (4 + Math.random() * 4) * u;
        const g = new Graphics().rect(-r, -r * 0.6, r * 2, r * 1.2).fill(Math.random() < 0.5 ? 0xffffff : 0xdfe6ee);
        g.visible = false;
        return { g, vx: (Math.random() * 340 - 170) * u, vy: (Math.random() * 220 - 260) * u, vr: Math.random() * 20 - 10 };
      });

      const stampY = row.y - 130 * u;
      const sent = stamp(word, u);
      sent.position.set(W / 2, stampY);
      sent.visible = false;
      const sub = bigText(line, 15 * u, 0xffffff, 0x04140d, 15 * u * 0.18);
      sub.position.set(W / 2, row.y - 68 * u);
      sub.scale.set(Math.min(1, (W * 0.92) / Math.max(1, sub.width)));
      sub.visible = false;
      const clearedY = row.y + 66 * u > H * (620 / 700) ? row.y - 200 * u : row.y + 66 * u;
      const clearedText = bigText('WEEK CLEARED', 28 * u, GOLD, 0x3a2200, 28 * u * 0.18);
      clearedText.position.set(W / 2, clearedY);
      clearedText.rotation = -0.08;
      clearedText.visible = false;

      stage.addChild(dim, crackLines, ...scraps.map((s) => s.g), trail, page, star, frame, sent, sub, clearedText);

      /** Where the shuriken is on its flight: a lift-and-drop arc from the row to the impact point. */
      const along = (p: number) => ({ x: lerp(from.x, hit.x, p), y: lerp(from.y, hit.y, p) - Math.sin(p * Math.PI) * 60 * u });

      return [
        { start: 0, end: 150, update: (p) => (dim.alpha = 0.4 * p) },
        {
          // The résumé springs up, tilts, then folds edge-on.
          start: 0,
          end: FOLD_AT,
          update: (_p, t) => {
            const pop = easeOutBack(clamp(t / 260));
            const fold = t < 280 ? 1 : 1 - clamp((t - 280) / 120);
            page.scale.set(u * pop * fold, u * pop);
            page.rotation = lerp(-0.25, 0.08, clamp(t / 280));
          },
          exit: () => (page.visible = false),
        },
        {
          // ...and opens out again as the shuriken.
          start: FOLD_AT,
          end: FLY_AT,
          enter: () => (star.visible = true),
          update: (p) => {
            star.position.set(from.x, from.y);
            star.scale.set(u * p, u);
          },
        },
        {
          start: FLY_AT,
          end: IMPACT_AT,
          update: (p, t) => {
            const e = easeIn(p);
            const at = along(e);
            star.position.set(at.x, at.y);
            star.scale.set(u * (1 + 0.3 * e));
            star.rotation = t * 0.05;
            trail.clear();
            for (let i = 1; i < 6; i++) {
              const back = along(clamp(e - i * 0.05));
              trail.moveTo(back.x, back.y).lineTo(at.x, at.y).stroke({ width: 3, color: JOBS_GREEN, alpha: 0.55 });
            }
          },
          exit: () => {
            trail.clear();
            star.position.set(hit.x, hit.y);
            star.scale.set(1.3 * u);
            star.rotation = 0.4;
          },
        },
        {
          start: IMPACT_AT,
          end: STAMP_AT,
          enter: () => (frame.visible = true),
          update: (_p, t) => {
            frameBlack.visible = t < INVERT_AT;
            frameWhite.visible = t >= INVERT_AT;
          },
          exit: () => {
            frame.visible = false;
            crackLines.visible = true;
            for (const s of scraps) s.g.visible = true;
          },
        },
        { start: IMPACT_AT, end: IMPACT_AT + 300, update: (p) => shake(9 * (1 - p)) },
        {
          start: STAMP_AT,
          end: RESUME_STRIKE_MS,
          update: (_p, t) => {
            const k = (t - 900) / 1000;
            for (const s of scraps) {
              s.g.position.set(hit.x + s.vx * k, hit.y + s.vy * k + 500 * u * k * k);
              s.g.rotation = s.vr * k;
            }
          },
        },
        {
          start: STAMP_AT,
          end: STAMP_AT + 150,
          enter: () => (sent.visible = true),
          update: (p) => sent.scale.set(u * lerp(2.6, 1, easeOut(p))),
        },
        { start: LINE_AT, end: LINE_AT + 1, enter: () => (sub.visible = true) },
        ...(cleared
          ? [
              {
                start: CLEARED_AT,
                end: CLEARED_AT + 160,
                enter: () => (clearedText.visible = true),
                update: (p: number) => clearedText.scale.set(lerp(1.8, 1, easeOutBack(p))),
              },
            ]
          : []),
        { start: FADE_AT, end: RESUME_STRIKE_MS, update: (p) => (stage.alpha = 1 - p) },
      ];
    },
  });
};
