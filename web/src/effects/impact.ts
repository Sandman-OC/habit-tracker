import { ColorMatrixFilter, Container, Graphics } from 'pixi.js';
import { easeOut, inkMatrix } from './kit.ts';
import type { Cue, Sound } from './sound.ts';

/**
 * The impact kit every reworked game shares: a game clock that freezes
 * (world time stops) and runs in slow motion (world time scaled), impact
 * frames held for a set time, a camera punch toward the hit point and a
 * decaying shake.
 *
 * Two clocks run side by side. Real time is requestAnimationFrame's: the
 * impact frames, the camera punch and the shake run on it, so they play
 * through a freeze. World time is what a game moves its bugs, fists and
 * sparks by: it stands still in a freeze and crawls in slow motion.
 *
 * Impact frames are chosen by the time since the hit, never by counting
 * screen refreshes, so a 120 Hz iPhone shows them for as long as a 60 Hz one.
 */

/**
 * How one impact frame looks.
 * - black: a black sheet, white rays from the hit point and the subject's white silhouette.
 * - white: its negative.
 * - ink: the scene itself pushed to pure black and white (inkMatrix), with white rays.
 * - tint: a black sheet with the subject's silhouette and rays in one colour, for tier colours and the x-ray.
 */
export type ImpactLook = 'black' | 'white' | 'ink' | 'tint';

export interface ImpactPreset {
  name: 'light' | 'heavy' | 'finisher';
  /** Frames shown back to back from the hit, each held frameMs of real time. */
  looks: readonly ImpactLook[];
  frameMs: number;
  /** Real milliseconds world time stands still from the hit. */
  freezeMs: number;
  /** Real milliseconds of slow motion after the freeze, at slowRate world speed. */
  slowMs: number;
  slowRate: number;
  /** How far the camera zooms toward the hit point: 0.1 is 10% closer. */
  punch: number;
  /** Shake in CSS pixels at the hit, decaying on real time. */
  shake: number;
  cue: Cue;
}

export const LIGHT_HIT: ImpactPreset = {
  name: 'light',
  looks: ['black', 'white'],
  frameMs: 60,
  freezeMs: 120,
  slowMs: 0,
  slowRate: 1,
  punch: 0.06,
  shake: 6,
  cue: 'impact-light',
};

export const HEAVY_HIT: ImpactPreset = {
  name: 'heavy',
  looks: ['black', 'white', 'ink', 'black'],
  frameMs: 80,
  freezeMs: 320,
  slowMs: 0,
  slowRate: 1,
  punch: 0.12,
  shake: 16,
  cue: 'impact-heavy',
};

export const FINISHER_HIT: ImpactPreset = {
  name: 'finisher',
  looks: ['black', 'white', 'ink', 'tint', 'white', 'black', 'ink', 'white'],
  frameMs: 90,
  freezeMs: 720,
  slowMs: 1500,
  slowRate: 0.2,
  punch: 0.2,
  shake: 30,
  cue: 'impact-finisher',
};

const RANK = { light: 1, heavy: 2, finisher: 3 } as const;

/** The frame shown `ms` of real time after a hit with `p`, from 0, or -1 when none is. */
export function frameAt(p: ImpactPreset, ms: number): number {
  if (ms < 0) return -1;
  const i = Math.floor(ms / p.frameMs);
  return i < p.looks.length ? i : -1;
}

/** World milliseconds that pass between real times `a` and `b`, measured from a hit with `p`. */
export function worldBetween(p: ImpactPreset, a: number, b: number): number {
  const freezeEnd = p.freezeMs;
  const slowEnd = p.freezeMs + p.slowMs;
  const overlap = (lo: number, hi: number) => Math.max(0, Math.min(b, hi) - Math.max(a, lo));
  return overlap(-Infinity, 0) + overlap(freezeEnd, slowEnd) * p.slowRate + overlap(slowEnd, Infinity);
}

/**
 * The game clock: real time in, world time out. A hit starts its preset's
 * freeze and slow motion; a weaker hit while a stronger one is still frozen
 * or slowed is left out, so a stray tap never cuts a finisher short.
 */
export class GameClock {
  /** World milliseconds since the clock started. */
  world = 0;
  private last: number | null = null;
  private hitAt = -Infinity;
  private preset: ImpactPreset | null = null;

  /** Starts `p`'s freeze at real time `now`. False when a stronger hit is still playing. */
  hit(p: ImpactPreset, now: number): boolean {
    const cur = this.preset;
    if (cur && now - this.hitAt < cur.freezeMs + cur.slowMs && RANK[p.name] < RANK[cur.name]) return false;
    this.preset = p;
    this.hitAt = now;
    return true;
  }

  /** Moves the clock to real time `now`; returns the world milliseconds that passed. */
  advanceTo(now: number): number {
    const last = this.last ?? now;
    this.last = now;
    const dw = this.preset ? worldBetween(this.preset, last - this.hitAt, now - this.hitAt) : now - last;
    this.world += dw;
    return dw;
  }

  /** The playing preset, if any hit has landed. */
  get current(): ImpactPreset | null {
    return this.preset;
  }

  /** Real milliseconds since the last hit, at real time `now`. */
  since(now: number): number {
    return now - this.hitAt;
  }

  frozen(now: number): boolean {
    return !!this.preset && this.since(now) >= 0 && this.since(now) < this.preset.freezeMs;
  }

  slowed(now: number): boolean {
    const p = this.preset;
    const s = this.since(now);
    return !!p && s >= p.freezeMs && s < p.freezeMs + p.slowMs;
  }

  /** The impact frame showing at real time `now`, or -1. */
  frame(now: number): number {
    return this.preset ? frameAt(this.preset, this.since(now)) : -1;
  }
}

export interface Point {
  x: number;
  y: number;
}

export interface HitOptions {
  /** Where the hit lands, in the scene's own coordinates: the rays and camera punch centre here. */
  at: Point;
  /** Draws the struck thing's silhouette into `g` in one colour, for the sheet frames. */
  silhouette?: (g: Graphics, colour: number) => void;
  /** The tint frame's colour; white when left out. */
  tint?: number;
}

export interface ImpactOptions {
  /** Its data attributes report the kit's state: data-hitstop, data-slowmo, data-impact, data-impact-frames, data-impact-hit. */
  host: HTMLElement;
  /** The container the camera punches and shakes. Add `layer` right above it, in the same parent. */
  scene: Container;
  W: number;
  H: number;
  sound?: Sound;
}

export interface FrameResult {
  /** World milliseconds that passed this frame. */
  worldMs: number;
  /** Real milliseconds that passed this frame. */
  realMs: number;
  /** The scene's ink filter while an ink frame shows, otherwise null. */
  ink: ColorMatrixFilter | null;
}

export interface Impact {
  /** The impact frames' sheet; it moves with the scene. */
  layer: Container;
  clock: GameClock;
  /** Lands a hit with `p` now. False when a stronger hit is still playing. */
  hit(p: ImpactPreset, o: HitOptions): boolean;
  /** Adds a shake of `px` CSS pixels, for knocks that need no freeze. */
  shake(px: number): void;
  /** Call once per animation frame, before moving anything, with requestAnimationFrame's time. */
  update(now: number): FrameResult;
  frozen(): boolean;
  slowed(): boolean;
}

export function createImpact(o: ImpactOptions): Impact {
  const { host, scene, W, H } = o;
  const clock = new GameClock();
  const layer = new Container();
  const sheet = new Graphics();
  layer.addChild(sheet);
  const ink = new ColorMatrixFilter();
  const reach = Math.hypot(W, H) * 1.6;
  let hit: HitOptions = { at: { x: W / 2, y: H / 2 } };
  let serial = 0;
  let shownSerial = -1;
  let shownFrame = -1;
  let frames = 0;
  let shake = 0;
  let last = performance.now();
  let now = last;
  host.dataset.impactFrames = '0';

  const rays = (g: Graphics, colour: number, alpha: number, turn: number, width: number) => {
    const { x, y } = hit.at;
    for (let j = 0; j < 30; j++) {
      const a = (j / 30) * Math.PI * 2 + turn + (j % 3) * 0.04;
      const w = width * (0.6 + (j % 4) * 0.25);
      // Rays start a little off the hit point, so the struck thing's middle reads.
      const r0 = 18 + (j % 5) * 10;
      g.poly([x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a - w) * reach, y + Math.sin(a - w) * reach, x + Math.cos(a + w) * reach, y + Math.sin(a + w) * reach]).fill({ color: colour, alpha });
    }
  };

  const draw = (look: ImpactLook, frame: number) => {
    sheet.clear();
    // Big enough to cover the screen through the camera punch and the shake.
    const cover = () => sheet.rect(-W, -H, W * 3, H * 3);
    const turn = frame * 0.37;
    if (look === 'ink') {
      rays(sheet, 0xffffff, 0.85, turn, 0.022);
      return;
    }
    const bg = look === 'white' ? 0xffffff : 0x000000;
    const fg = look === 'white' ? 0x000000 : look === 'tint' ? (hit.tint ?? 0xffffff) : 0xffffff;
    cover().fill(bg);
    rays(sheet, fg, 1, turn, 0.03);
    hit.silhouette?.(sheet, fg);
  };

  return {
    layer,
    clock,
    hit(p, opts) {
      const t = performance.now();
      if (!clock.hit(p, t)) return false;
      hit = opts;
      serial++;
      shake = Math.max(shake, p.shake);
      o.sound?.layer([{ cue: p.cue, at: 0 }]);
      return true;
    },
    shake(px) {
      shake = Math.max(shake, px);
    },
    frozen: () => clock.frozen(now),
    slowed: () => clock.slowed(now),
    update(t) {
      now = t;
      const realMs = Math.max(0, now - last);
      last = now;
      const worldMs = clock.advanceTo(now);
      const p = clock.current;
      const frame = clock.frame(now);
      const look = p && frame >= 0 ? p.looks[frame]! : null;
      if (look) {
        draw(look, frame);
        if (serial !== shownSerial || frame !== shownFrame) {
          shownSerial = serial;
          shownFrame = frame;
          frames++;
        }
      } else {
        sheet.clear();
      }

      // The camera holds its punch through the freeze, then eases back.
      let zoom = 0;
      if (p) {
        const s = clock.since(now);
        const back = Math.max(300, p.slowMs * 0.6);
        zoom = s < 0 ? 0 : s < p.freezeMs ? p.punch : p.punch * (1 - easeOut(Math.min(1, (s - p.freezeMs) / back)));
      }
      const sx = (Math.random() * 2 - 1) * shake;
      const sy = (Math.random() * 2 - 1) * shake * 0.8;
      shake = shake < 0.3 ? 0 : shake * Math.exp((-7 * realMs) / 1000);
      // Zoom about the hit point and draw it toward the screen's middle, further the harder the punch.
      // The pull stays within what the zoom adds at each edge, so the zoom alone never uncovers the screen's edge;
      // the shake added after it can still show a few pixels there, as a whole-stage shake always has.
      const { x, y } = hit.at;
      const pull = (from: number, size: number) => Math.min(from * zoom, Math.max(-(size - from) * zoom, (size / 2 - from) * zoom * 1.25));
      for (const c of [scene, layer]) {
        c.pivot.set(x, y);
        c.scale.set(1 + zoom);
        c.position.set(x + pull(x, W) + sx, y + pull(y, H) + sy);
      }

      host.dataset.hitstop = clock.frozen(now) ? '1' : '0';
      host.dataset.slowmo = clock.slowed(now) ? '1' : '0';
      host.dataset.impact = look ?? '';
      host.dataset.impactFrames = String(frames);
      host.dataset.impactHit = p?.name ?? '';
      if (look === 'ink') ink.matrix = inkMatrix(frame % 2 === 1);
      return { worldMs, realMs, ink: look === 'ink' ? ink : null };
    },
  };
}
