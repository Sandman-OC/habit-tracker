import { Application, Container, Graphics, Text, type Filter } from 'pixi.js';
import { GlowFilter, RGBSplitFilter, ShockwaveFilter, ZoomBlurFilter } from 'pixi-filters';
import { tierColour } from '../theme.ts';
import type { EffectPlan, Layer } from './plan.ts';
import type { Cue, Sound } from './sound.ts';

/**
 * The seal slam and its tier layers, drawn with PixiJS on a full-screen canvas
 * over the dashboard. The dashboard element itself is shaken and filtered too,
 * so impact frames, colour split and the gold transformation hit the real
 * screen, not only the canvas.
 *
 * Everything runs on one timeline of tracks measured in milliseconds from the
 * tap. Time comes from requestAnimationFrame's clock, so a test that controls
 * the page clock can stop the effect on any frame.
 */

export interface PlayOptions {
  plan: EffectPlan;
  /** The dashboard element: shaken, filtered, and its streak number popped. */
  root: HTMLElement;
  /** Where the seal lands, in viewport pixels: tonight's check-in row. */
  target: { x: number; y: number };
  sound: Sound;
  /** For the milestone title card, such as "NEXT: RAMPAGE IN 7 NIGHTS". */
  nextLine: string;
  /** True when a tap on the sealed reward started it: the seal cracks first. */
  sealBroken?: boolean;
}

export interface Playing {
  done: Promise<void>;
  skip(): void;
}

interface Track {
  layer?: Layer;
  start: number;
  end: number;
  enter?(): void;
  update?(p: number, t: number): void;
  exit?(): void;
  entered?: boolean;
  exited?: boolean;
}

/** Per-frame effect on the dashboard element and on the whole canvas. */
interface FrameFx {
  shakeX: number;
  shakeY: number;
  css: string[];
  filters: Filter[];
}

/** A tap must not skip the effect it just started; taps after this count. */
const SKIP_GUARD_MS = 250;
/** When the falling seal hits; the milestone pre-roll moves it later. */
const FALL_MS = 240;
const MILESTONE_PREROLL_MS = 1800;
/** With an impact frame, the layers after it wait until its three frames end. */
const IMPACT_FRAME_MS = 150;

let pixi: Promise<Application> | null = null;

function getPixi(): Promise<Application> {
  pixi ??= (async () => {
    const app = new Application();
    await app.init({
      backgroundAlpha: 0,
      antialias: true,
      autoStart: false,
      resizeTo: window,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    });
    return app;
  })();
  return pixi;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeIn = (p: number) => p * p * p;
function easeOutBack(p: number) {
  const c = 2.2;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
}

const HEAVY = '"Arial Black", "Helvetica Neue", Helvetica, system-ui, sans-serif';
const JAPANESE = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif';

function bigText(text: string, size: number, fill: number, stroke = 0x000000, strokeWidth = size * 0.12, family = HEAVY) {
  const t = new Text({
    text,
    style: {
      fontFamily: family,
      fontSize: size,
      fontWeight: '900',
      fontStyle: 'italic',
      fill,
      stroke: { color: stroke, width: strokeWidth, join: 'round' },
      align: 'center',
      letterSpacing: size * 0.02,
    },
  });
  t.anchor.set(0.5);
  return t;
}

function makeSeal(r: number, level: number, fill = 0xd7263d): Container {
  const seal = new Container();
  const body = new Graphics();
  const pts: number[] = [];
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    const rr = r * (i % 2 ? 0.96 : 1.03);
    pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  body.poly(pts).fill(fill);
  body.circle(0, 0, r * 0.84).stroke({ width: r * 0.07, color: 0xffffff });
  body.circle(0, 0, r * 0.72).stroke({ width: r * 0.025, color: 0xffffff, alpha: 0.8 });
  body.circle(0, 0, r).stroke({ width: r * 0.05, color: tierColour(level) });
  body
    .moveTo(-r * 0.38, r * 0.02)
    .lineTo(-r * 0.1, r * 0.3)
    .lineTo(r * 0.42, -r * 0.3)
    .stroke({ width: r * 0.16, color: 0xffffff, cap: 'round', join: 'round' });
  seal.addChild(body);
  return seal;
}

function bolt(g: Graphics, x0: number, y0: number, x1: number, y1: number, spread: number) {
  let pts = [
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ];
  let s = spread;
  for (let round = 0; round < 6; round++) {
    const next = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      next.push({ x: (a.x + b.x) / 2 + (Math.random() - 0.5) * s, y: (a.y + b.y) / 2 + (Math.random() - 0.5) * s * 0.3 }, b);
    }
    pts = next;
    s *= 0.55;
  }
  g.moveTo(pts[0]!.x, pts[0]!.y);
  for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
}

/** Starts PixiJS ahead of the first tap, so the first effect has no start-up delay. */
export function prepareStage(): void {
  void getPixi().then(() => (document.documentElement.dataset.effectsReady = 'true'));
}

export async function playEffect(o: PlayOptions): Promise<Playing> {
  const app = await getPixi();
  const { plan, root, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const P = { x: clamp(o.target.x, W * 0.25, W * 0.75), y: clamp(o.target.y, H * 0.3, H * 0.7) };
  const minSide = Math.min(W, H);
  const colour = tierColour(plan.tierLevel);
  const has = (l: Layer) => plan.layers.includes(l);
  const amp = (plan.milestone ? 1.4 : 1) * (plan.critical ? 1.5 : 1);

  const overlay = document.createElement('div');
  overlay.className = 'effect-overlay';
  overlay.dataset.testid = 'effect';
  overlay.dataset.layers = plan.layers.join(' ');
  overlay.dataset.tier = plan.tierName;
  overlay.dataset.night = String(plan.nightNumber);
  overlay.dataset.variant = plan.milestone ? 'milestone' : plan.critical ? 'critical' : 'ordinary';
  overlay.setAttribute('aria-label', `Night ${plan.nightNumber}, ${plan.tierName}. Tap to skip.`);
  overlay.setAttribute('role', 'img');
  overlay.appendChild(app.canvas);
  document.body.appendChild(overlay);
  app.resize();

  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  const tracks: Track[] = [];
  const cues: { cue: Cue; at: number }[] = [];
  const add = (t: Track) => tracks.push(t);
  /** A layer's main track; it records the layer as played when it starts drawing. */
  const addLayer = (layer: Layer | undefined, t: Track) => tracks.push({ ...t, layer });
  let fx: FrameFx = { shakeX: 0, shakeY: 0, css: [], filters: [] };

  const I = (plan.milestone ? MILESTONE_PREROLL_MS : 0) + FALL_MS;
  const F = I + (has('impact-frame') ? IMPACT_FRAME_MS : 0);
  const end = plan.durationMs;
  const fadeFrom = plan.milestone ? end - 300 : end - 400;

  const back = new Container();
  const mid = new Container();
  const front = new Container();
  stage.addChild(back, mid, front);

  // Dim the dashboard so the seal reads against it.
  const dim = new Graphics().rect(0, 0, W, H).fill(0x07040c);
  dim.alpha = 0;
  back.addChild(dim);
  add({ start: 0, end: I, update: (p) => (dim.alpha = Math.max(dim.alpha, lerp(0, 0.6, easeOut(p)))) });

  // ---- Milestone pre-roll: the night counts up on a black screen. ----
  if (plan.milestone) {
    const counter = bigText('0', minSide * 0.34, colour, 0x000000, minSide * 0.02);
    counter.position.set(W / 2, H * 0.45);
    const label = bigText('MILESTONE', minSide * 0.075, 0xffffff, 0x000000, 0);
    label.position.set(W / 2, H * 0.45 - minSide * 0.26);
    const sub = bigText('NIGHT', minSide * 0.07, 0xffffff, 0x000000, 0);
    sub.position.set(W / 2, H * 0.45 + minSide * 0.24);
    for (const t of [counter, label, sub]) {
      t.alpha = 0;
      front.addChild(t);
    }
    add({ start: 0, end: 250, update: (p) => (dim.alpha = lerp(0, 0.94, p)) });
    add({
      start: 150,
      end: 1050,
      enter: () => (counter.alpha = sub.alpha = 1),
      update: (p) => {
        counter.text = String(Math.round(plan.nightNumber * easeOut(p)));
        counter.scale.set(1 + 0.08 * Math.sin(p * 40));
      },
    });
    for (let i = 0; i < 10; i++) cues.push({ cue: 'tick', at: 150 + i * 90 });
    add({
      start: 1050,
      end: 1500,
      enter: () => (counter.text = String(plan.nightNumber)),
      update: (p) => {
        label.alpha = easeOut(p);
        label.scale.set(lerp(1.8, 1, easeOutBack(p)));
        counter.scale.set(lerp(1.5, 1.15, easeOutBack(p)));
      },
    });
    cues.push({ cue: 'boom', at: 1050 });
    const zoom = new ZoomBlurFilter({ strength: 0, center: { x: W / 2, y: H * 0.45 }, innerRadius: 0 });
    add({
      start: 1500,
      end: MILESTONE_PREROLL_MS,
      update: (p) => {
        zoom.strength = 0.5 * p;
        fx.filters.push(zoom);
        for (const t of [counter, label, sub]) t.alpha = 1 - p;
        counter.scale.set(lerp(1.15, 3, easeIn(p)));
        dim.alpha = lerp(0.94, 0.6, p);
      },
      exit: () => [counter, label, sub].forEach((t) => (t.visible = false)),
    });
  }

  // ---- The seal slam: every check-in, every tier. ----
  const sealR = minSide * 0.2;
  const seal = makeSeal(sealR, plan.tierLevel);
  seal.position.set(P.x, P.y);
  seal.alpha = 0;
  mid.addChild(seal);
  const fallBlur = new ZoomBlurFilter({ strength: 0, center: P, innerRadius: sealR * 0.5 });
  add({
    start: I - FALL_MS,
    end: I,
    update: (p) => {
      seal.alpha = clamp(p * 4);
      seal.scale.set(lerp(4.5, 1, easeIn(p)));
      seal.rotation = lerp(-0.6, -0.12, p);
      seal.y = lerp(P.y - H * 0.12, P.y, easeIn(p));
      fallBlur.strength = 0.35 * (1 - p * 0.5);
      fx.filters.push(fallBlur);
    },
  });
  // Squash on contact, then settle: the hit is felt in the shape.
  const squash = (start: number) =>
    add({
      start,
      end: start + 260,
      update: (p) => {
        const k = Math.sin(p * Math.PI) * (1 - p);
        seal.scale.set(1 + 0.35 * k, 1 - 0.3 * k);
      },
      exit: () => seal.scale.set(1),
    });
  squash(I);
  cues.push({ cue: 'boom', at: I });

  const debris = (start: number, count: number) => {
    const bits = Array.from({ length: count }, () => {
      const g = new Graphics();
      const s = 4 + Math.random() * 9;
      g.poly([-s, -s * 0.6, s * 0.8, -s, s, s * 0.7, -s * 0.5, s]).fill(Math.random() < 0.5 ? 0xffffff : colour);
      g.position.set(P.x, P.y + sealR * 0.6);
      g.visible = false;
      mid.addChild(g);
      const a = -Math.PI * (0.1 + Math.random() * 0.8);
      const v = 500 + Math.random() * 900;
      return { g, vx: Math.cos(a) * v, vy: Math.sin(a) * v, spin: (Math.random() - 0.5) * 20 };
    });
    add({
      start,
      end: start + 800,
      enter: () => bits.forEach((b) => (b.g.visible = true)),
      update: (p) => {
        const s = p * 0.8;
        for (const b of bits) {
          b.g.position.set(P.x + b.vx * s, P.y + sealR * 0.6 + b.vy * s + 1400 * s * s);
          b.g.rotation = b.spin * s;
          b.g.alpha = 1 - p;
        }
      },
      exit: () => bits.forEach((b) => (b.g.visible = false)),
    });
  };
  debris(I, 18);

  const stamp = bigText('CHECKED IN', Math.min(W * 0.13, 64), 0xffffff, 0x000000, 9);
  stamp.position.set(P.x, P.y + sealR * 1.45);
  stamp.rotation = -0.08;
  stamp.alpha = 0;
  front.addChild(stamp);
  add({
    start: F + 40,
    end: F + 360,
    update: (p) => {
      stamp.alpha = 1;
      stamp.scale.set(lerp(2.2, 1, easeOutBack(p)));
    },
  });

  // ---- Spark: flash, number pops ----
  if (has('flash')) {
    const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
    flash.alpha = 0;
    front.addChild(flash);
    addLayer('flash', { start: F, end: F + 320, update: (p) => (flash.alpha = 0.95 * (1 - p)), exit: () => (flash.alpha = 0) });
  }
  if (has('pop')) {
    const num = bigText(`NIGHT ${plan.nightNumber}`, Math.min(W * 0.11, 56), colour, 0x000000, 8);
    num.position.set(P.x, P.y - sealR * 1.45);
    num.alpha = 0;
    front.addChild(num);
    addLayer('pop', {
      start: F + 60,
      end: F + 480,
      enter: () => {
        const el = root.querySelector<HTMLElement>('[data-streak-number]');
        if (el) {
          el.classList.remove('pop');
          void el.offsetWidth;
          el.classList.add('pop');
        }
      },
      update: (p) => {
        num.alpha = 1;
        num.scale.set(lerp(2.4, 1, easeOutBack(p)));
      },
    });
  }

  // ---- Ignite: speed lines, sting ----
  if (has('speed-lines')) {
    const lines = new Graphics();
    back.addChild(lines);
    const diag = Math.hypot(W, H);
    let slot = -1;
    addLayer('speed-lines', {
      start: F,
      end: F + 1100,
      update: (p, t) => {
        const s = Math.floor(t / 55);
        if (s !== slot) {
          slot = s;
          lines.clear();
          for (let i = 0; i < 52; i++) {
            const a = Math.random() * Math.PI * 2;
            const r0 = minSide * (0.3 + Math.random() * 0.15);
            const w = 0.004 + Math.random() * 0.012;
            lines
              .poly([
                P.x + Math.cos(a) * r0,
                P.y + Math.sin(a) * r0,
                P.x + Math.cos(a - w) * diag,
                P.y + Math.sin(a - w) * diag,
                P.x + Math.cos(a + w) * diag,
                P.y + Math.sin(a + w) * diag,
              ])
              .fill(0xffffff);
          }
        }
        lines.alpha = 0.9 * (1 - easeIn(p));
      },
      exit: () => lines.clear(),
    });
  }
  if (has('sting')) {
    cues.push({ cue: 'sting', at: F + 40 });
    // The sting is only sound; its track marks the moment it plays.
    addLayer('sting', { start: F + 40, end: F + 41 });
  }

  // ---- Fury: shake, ドン ----
  const shake = (start: number, ms: number, px: number, layer?: Layer) =>
    addLayer(layer, {
      start,
      end: start + ms,
      update: (p) => {
        const a = px * (1 - p) ** 2;
        fx.shakeX += (Math.random() * 2 - 1) * a;
        fx.shakeY += (Math.random() * 2 - 1) * a * 0.8;
      },
    });
  if (has('shake')) shake(F, 480, (14 + plan.tierLevel * 2) * amp, 'shake');
  if (has('don')) {
    const don = bigText('ドン', minSide * 0.3, 0xffe14d, 0x000000, minSide * 0.035, JAPANESE);
    don.position.set(Math.max(W * 0.3, P.x - sealR * 1.1), P.y - sealR * 2.3);
    don.rotation = -0.22;
    don.alpha = 0;
    front.addChild(don);
    addLayer('don', {
      start: F + 60,
      end: F + 1000,
      update: (p) => {
        don.alpha = p < 0.8 ? 1 : 1 - (p - 0.8) / 0.2;
        don.scale.set(p < 0.25 ? lerp(2.4, 1, easeOutBack(p / 0.25)) : 1 + 0.05 * p);
      },
    });
    cues.push({ cue: 'don', at: F + 60 });
  }

  // ---- Rampage: black-and-white impact frame, three hard frames ----
  if (has('impact-frame')) {
    const frame = new Graphics();
    front.addChild(frame);
    const diag = Math.hypot(W, H);
    addLayer('impact-frame', {
      start: I,
      end: F,
      update: (_p, t) => {
        const k = Math.floor((t - I) / 50);
        const dark = k !== 1;
        const bg = dark ? 0x000000 : 0xffffff;
        const fg = dark ? 0xffffff : 0x000000;
        frame.clear().rect(0, 0, W, H).fill(bg);
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2 + k;
          const w = 0.05;
          frame
            .poly([P.x, P.y, P.x + Math.cos(a - w) * diag, P.y + Math.sin(a - w) * diag, P.x + Math.cos(a + w) * diag, P.y + Math.sin(a + w) * diag])
            .fill(fg);
        }
        frame.circle(P.x, P.y, sealR * 1.05).fill(bg).circle(P.x, P.y, sealR * 0.8).fill(fg);
        fx.css.push(dark ? 'grayscale(1) contrast(9) invert(1)' : 'grayscale(1) contrast(9)');
      },
      exit: () => frame.clear(),
    });
    cues.push({ cue: 'crack', at: I });
  }

  // ---- Ascend: shockwave ring ----
  if (has('shockwave')) {
    const speed = 1100; // px per second, shared by the drawn ring and the filter's wave front
    const wave = new ShockwaveFilter({ center: P, amplitude: 34, wavelength: 160, speed, brightness: 1.25, radius: -1, time: 0 });
    const ring = new Graphics();
    back.addChild(ring);
    addLayer('shockwave', {
      start: F + 40,
      end: F + 840,
      update: (p) => {
        const secs = (p * 800) / 1000;
        wave.time = secs;
        fx.filters.push(wave);
        const r = speed * secs;
        ring
          .clear()
          .circle(P.x, P.y, r)
          .stroke({ width: lerp(22, 2, p), color: 0xffffff, alpha: 1 - p })
          .circle(P.x, P.y, r * 0.86)
          .stroke({ width: lerp(10, 1, p), color: colour, alpha: 1 - p });
      },
      exit: () => ring.clear(),
    });
    cues.push({ cue: 'shockwave', at: F + 40 });
  }

  // ---- Overdrive: lightning, colour split ----
  if (has('lightning')) {
    const bolts = new Graphics();
    bolts.filters = [new GlowFilter({ distance: 18, outerStrength: 4, innerStrength: 0, color: 0x7fd4ff, quality: 0.2 })];
    front.addChild(bolts);
    const glow = new Graphics().rect(0, 0, W, H).fill(0x9fdcff);
    glow.alpha = 0;
    back.addChild(glow);
    let slot = -1;
    addLayer('lightning', {
      start: F + 80,
      end: F + 640,
      update: (_p, t) => {
        const s = Math.floor((t - F - 80) / 70);
        if (s === slot) return;
        slot = s;
        bolts.clear();
        const on = s % 2 === 0;
        glow.alpha = on ? 0.22 : 0;
        if (!on) return;
        for (let i = 0; i < 4; i++) {
          bolt(bolts, W * (0.1 + Math.random() * 0.8), -10, P.x + (Math.random() - 0.5) * sealR, P.y, W * 0.45);
          bolts.stroke({ width: 7, color: 0xbfe6ff });
          bolt(bolts, W * Math.random(), -10, P.x, P.y, W * 0.3);
          bolts.stroke({ width: 3, color: 0xffffff });
        }
      },
      exit: () => {
        bolts.clear();
        glow.alpha = 0;
      },
    });
    cues.push({ cue: 'lightning', at: F + 80 });
  }
  if (has('colour-split')) {
    const split = new RGBSplitFilter({ red: { x: 0, y: 0 }, green: { x: 0, y: 0 }, blue: { x: 0, y: 0 } });
    addLayer('colour-split', {
      start: F,
      end: F + 700,
      update: (p) => {
        const k = 11 * (1 - p) * (0.6 + 0.4 * Math.random());
        split.red = { x: -k, y: 0 };
        split.green = { x: 0, y: k * 0.4 };
        split.blue = { x: k, y: 0 };
        fx.filters.push(split);
        fx.css.push(`drop-shadow(${k.toFixed(1)}px 0 0 rgba(255,0,80,.6)) drop-shadow(${(-k).toFixed(1)}px 0 0 rgba(0,230,255,.6))`);
      },
    });
  }

  // ---- Legend: full-screen cut-in banner ----
  if (has('cut-in')) {
    const cut = new Container();
    cut.position.set(W / 2, H * 0.36);
    cut.rotation = -0.17;
    cut.visible = false;
    const bw = Math.hypot(W, H) * 1.3;
    const bh = H * 0.22;
    const band = new Graphics()
      .rect(-bw / 2, -bh / 2, bw, bh)
      .fill(0x000000)
      .rect(-bw / 2, -bh / 2, bw, 10)
      .fill(colour)
      .rect(-bw / 2, bh / 2 - 10, bw, 10)
      .fill(colour);
    const streaks = new Graphics();
    for (let i = 0; i < 30; i++) {
      streaks.rect(-bw / 2 + Math.random() * bw, -bh / 2 + 14 + Math.random() * (bh - 28), 60 + Math.random() * 200, 2).fill({ color: 0xffffff, alpha: 0.35 });
    }
    const name = bigText(plan.tierName.toUpperCase(), Math.min(bh * 0.5, W * 0.17), colour, 0xffffff, 4);
    // Long names such as TRANSCEND would run off a phone's width at full size.
    name.scale.set(Math.min(1, (W * 0.86) / name.width));
    const night = bigText(`NIGHT ${plan.nightNumber}`, bh * 0.14, 0xffffff, 0x000000, 0);
    night.position.set(0, bh * 0.32);
    name.position.set(0, -bh * 0.04);
    cut.addChild(band, streaks, name, night);
    front.addChild(cut);
    const s = F + 250;
    addLayer('cut-in', {
      start: s,
      end: s + 1200,
      enter: () => (cut.visible = true),
      update: (p) => {
        const x = p < 0.18 ? lerp(-W * 1.5, 0, easeOut(p / 0.18)) : p < 0.82 ? lerp(0, 24, (p - 0.18) / 0.64) : lerp(24, W * 1.6, easeIn((p - 0.82) / 0.18));
        cut.x = W / 2 + x;
        streaks.x = -((p * 4000) % 400);
      },
      exit: () => (cut.visible = false),
    });
    cues.push({ cue: 'swoosh', at: s });
  }

  // ---- Mythic: screen shatter ----
  if (has('shatter')) {
    const diag = Math.hypot(W, H);
    const rings = [0, minSide * 0.25, minSide * 0.6, diag];
    const sectors = 12;
    const angles = Array.from({ length: sectors }, (_, i) => ((i + Math.random() * 0.6) / sectors) * Math.PI * 2);
    const pt = (ri: number, ai: number) => {
      const a = angles[ai % sectors]!;
      const r = rings[ri]! * (ri === 0 || ri === 3 ? 1 : 0.85 + Math.random() * 0.3);
      return { x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r };
    };
    const shards: { g: Graphics; cx: number; cy: number; vx: number; vy: number; spin: number }[] = [];
    const glass = new Container();
    front.addChild(glass);
    for (let ri = 0; ri < 3; ri++) {
      for (let ai = 0; ai < sectors; ai++) {
        const quad = [pt(ri, ai), pt(ri, ai + 1), pt(ri + 1, ai + 1), pt(ri + 1, ai)];
        const tris = ri === 0 ? [[quad[0]!, quad[2]!, quad[3]!]] : [
          [quad[0]!, quad[1]!, quad[2]!],
          [quad[0]!, quad[2]!, quad[3]!],
        ];
        for (const tri of tris) {
          const cx = (tri[0]!.x + tri[1]!.x + tri[2]!.x) / 3;
          const cy = (tri[0]!.y + tri[1]!.y + tri[2]!.y) / 3;
          const g = new Graphics()
            .poly(tri.flatMap((q) => [q.x - cx, q.y - cy]))
            .fill({ color: colour, alpha: 0.3 })
            .stroke({ width: 2.5, color: 0xffffff, alpha: 0.9 });
          g.position.set(cx, cy);
          const d = Math.max(1, Math.hypot(cx - P.x, cy - P.y));
          const v = 300 + Math.random() * 500;
          shards.push({ g, cx, cy, vx: ((cx - P.x) / d) * v, vy: ((cy - P.y) / d) * v - 200, spin: (Math.random() - 0.5) * 6 });
          glass.addChild(g);
        }
      }
    }
    glass.visible = false;
    const crackAt = F + 150;
    const flyAt = F + 520;
    add({ start: crackAt, end: flyAt, enter: () => (glass.visible = true), update: (p) => (glass.alpha = easeOut(p)) });
    addLayer('shatter', {
      start: flyAt,
      end: flyAt + 1000,
      update: (p) => {
        const s = p;
        for (const sh of shards) {
          sh.g.position.set(sh.cx + sh.vx * s, sh.cy + sh.vy * s + 1600 * s * s);
          sh.g.rotation = sh.spin * s;
        }
        glass.alpha = 1 - easeIn(p);
      },
      exit: () => (glass.visible = false),
    });
    cues.push({ cue: 'crack', at: crackAt }, { cue: 'shatter', at: flyAt });
  }

  // ---- Transcend: gold transformation ----
  if (has('gold')) {
    const rays = new Graphics();
    const diag = Math.hypot(W, H);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      rays.poly([0, 0, Math.cos(a - 0.06) * diag, Math.sin(a - 0.06) * diag, Math.cos(a + 0.06) * diag, Math.sin(a + 0.06) * diag]).fill(0xffd86b);
    }
    rays.position.set(P.x, P.y);
    const goldSeal = makeSeal(sealR, plan.tierLevel, 0xe8a200);
    goldSeal.alpha = 0;
    seal.addChild(goldSeal);
    rays.alpha = 0;
    back.addChild(rays);
    const sparks = Array.from({ length: 70 }, () => {
      const g = new Graphics().circle(0, 0, 1.5 + Math.random() * 3).fill(Math.random() < 0.3 ? 0xffffff : 0xffcc33);
      g.visible = false;
      front.addChild(g);
      return { g, x: Math.random() * W, y0: H * (0.6 + Math.random() * 0.5), v: 250 + Math.random() * 500, phase: Math.random() * 6 };
    });
    addLayer('gold', {
      start: F,
      end: F + 1500,
      enter: () => sparks.forEach((s) => (s.g.visible = true)),
      update: (p, t) => {
        goldSeal.alpha = clamp(p * 5);
        const pulse = Math.sin(p * Math.PI) * (0.75 + 0.25 * Math.sin(t / 60));
        rays.alpha = 0.45 * pulse;
        rays.rotation = p * 0.6;
        fx.css.push(`sepia(${pulse.toFixed(2)}) saturate(${(1 + 3 * pulse).toFixed(2)}) hue-rotate(${(-10 * pulse).toFixed(1)}deg) brightness(${(1 + 0.15 * pulse).toFixed(2)})`);
        for (const s of sparks) {
          s.g.position.set(s.x + Math.sin(t / 200 + s.phase) * 12, s.y0 - s.v * p * 1.5);
          s.g.alpha = 1 - p;
        }
      },
      exit: () => sparks.forEach((s) => (s.g.visible = false)),
    });
    cues.push({ cue: 'gold', at: F + 100 });
  }

  // ---- Critical: about one night in eight, a second hit ----
  if (plan.critical) {
    const crit = bigText('CRITICAL!', Math.min(W * 0.16, 80), 0xff2b2b, 0xfff36b, 9);
    crit.position.set(W / 2, H * 0.17);
    crit.rotation = -0.12;
    crit.alpha = 0;
    front.addChild(crit);
    const red = new Graphics().rect(0, 0, W, H).fill(0xff1a1a);
    red.alpha = 0;
    back.addChild(red);
    const second = F + 420;
    add({
      start: F + 80,
      end: end - 300,
      update: (p, t) => {
        crit.alpha = 1;
        const jitter = t < second + 300 ? 6 : 1;
        crit.position.set(W / 2 + (Math.random() - 0.5) * jitter, H * 0.17 + (Math.random() - 0.5) * jitter);
        crit.scale.set(p < 0.15 ? lerp(3, 1, easeOutBack(p / 0.15)) : 1);
      },
    });
    add({ start: second, end: second + 350, update: (p) => (red.alpha = 0.45 * (1 - p)) });
    squash(second);
    shake(second, 420, 26 * amp);
    debris(second, 12);
    cues.push({ cue: 'critical', at: F + 60 }, { cue: 'boom', at: second });
  }

  // ---- Milestone title card ----
  if (plan.milestone) {
    const title = new Container();
    title.visible = false;
    const band = new Graphics().rect(0, -H * 0.16, W, H * 0.32).fill({ color: 0x000000, alpha: 0.88 });
    const heading = plan.eternalMarks > 0 && plan.nightNumber > 365 ? 'ETERNAL' : plan.tierName.toUpperCase();
    const name = bigText(heading, Math.min(W * 0.2, 96), colour, 0xffffff, 3);
    name.filters = [new GlowFilter({ distance: 20, outerStrength: 3, color: colour, quality: 0.2 })];
    const unlocked = bigText(heading === 'ETERNAL' ? `ETERNAL MARK ×${plan.eternalMarks}` : 'TIER UNLOCKED', Math.min(W * 0.055, 26), 0xffffff, 0x000000, 0);
    unlocked.position.set(0, -H * 0.1);
    const next = bigText(o.nextLine, Math.min(W * 0.045, 20), 0xffffff, 0x000000, 0);
    next.position.set(0, H * 0.1);
    name.position.set(0, 0);
    title.addChild(band);
    const words = new Container();
    words.position.set(W / 2, 0);
    words.addChild(name, unlocked, next);
    title.addChild(words);
    title.position.set(0, H / 2);
    front.addChild(title);
    const s = F + 1500;
    add({
      start: s,
      end: end - 300,
      enter: () => (title.visible = true),
      update: (p) => {
        title.alpha = clamp(p * 6);
        // The title card takes the screen: the slam's own words and seal clear out of its way.
        const away = 1 - clamp(p * 8);
        mid.alpha = away;
        for (const child of front.children) if (child !== title) child.alpha = Math.min(child.alpha, away);
        name.scale.set(p < 0.2 ? lerp(2, 1, easeOutBack(p / 0.2)) : 1 + 0.04 * (p - 0.2));
      },
    });
    shake(s, 300, 10);
    cues.push({ cue: 'fanfare', at: s });
  }

  add({ start: fadeFrom, end, update: (p) => (stage.alpha = 1 - p) });

  if (o.sealBroken) cues.push({ cue: 'seal-break', at: 0 });

  // ---- Run ----
  sound.play(cues);
  let finished = false;
  let raf = 0;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const t0 = performance.now();
  const played = new Set<Layer>();

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    sound.stop();
    root.style.transform = '';
    root.style.filter = '';
    stage.removeChildren().forEach((c) => c.destroy({ children: true }));
    stage.filters = [];
    app.render();
    overlay.remove();
    resolve();
  };

  const frame = () => {
    const t = performance.now() - t0;
    fx = { shakeX: 0, shakeY: 0, css: [], filters: [] };
    for (const tr of tracks) {
      if (tr.exited || t < tr.start) continue;
      if (!tr.entered) {
        tr.entered = true;
        if (tr.layer) played.add(tr.layer);
        tr.enter?.();
      }
      tr.update?.(clamp((t - tr.start) / (tr.end - tr.start)), t);
      if (t >= tr.end) {
        tr.exited = true;
        tr.exit?.();
      }
    }
    root.style.transform = fx.shakeX || fx.shakeY ? `translate(${fx.shakeX.toFixed(1)}px, ${fx.shakeY.toFixed(1)}px)` : '';
    root.style.filter = fx.css.join(' ');
    stage.position.set(fx.shakeX, fx.shakeY);
    stage.filters = fx.filters;
    app.render();
    overlay.dataset.t = String(Math.round(t));
    overlay.dataset.played = [...played].join(' ');
    document.body.dataset.lastEffectPlayed = overlay.dataset.played;
    if (t >= end) finish();
    else raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  overlay.addEventListener('pointerdown', () => {
    if (performance.now() - t0 >= SKIP_GUARD_MS) finish();
  });

  return { done, skip: finish };
}
