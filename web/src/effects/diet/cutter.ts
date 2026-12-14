import { Container, Graphics, type Text } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeOutBack, getPixi, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { DIET_AMBER, drawCraving, drawJunk, drawPlate } from './junk.ts';
import {
  afterCut,
  CUTS_TO_POP,
  cutsThrough,
  DEFLATE_S,
  isSlash,
  JUNK_RADIUS,
  junkAt,
  lob,
  partVelocities,
  PUFF_S,
  RESPAWN_S,
  throwGap,
  volleySize,
  type JunkKind,
  type Point,
} from './rules.ts';

/**
 * Craving Cutter: the Craving, a grinning burger-bun imp, hovers over a
 * night kitchen and lobs burgers, fries and doughnuts down at your plate,
 * two or three at a time.
 * Swipe through a piece to cut it into two paper-flat halves with white
 * sparks. Ten cuts and the Craving deflates and pops into paper confetti,
 * then puffs back up. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the other activities,
 * so a test that controls the page clock can step it frame by frame.
 * Positions follow the screen; sizes are the plan's 360 x 700 phone units
 * times u.
 */

export interface CutterOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** The screen's title and close button end here, in pixels; the Craving's meter goes below them. */
  hudTop: number;
  sound: Sound;
}

export interface CutterGame {
  stop(): void;
}

const GRAVITY = 420;
/** A lobbed piece's flight from the Craving's hands to the plate. */
const FLIGHT_S = [1.5, 1.9] as const;
const FIRST_THROW_S = 0.9;
const SPIN = 4;
const MAX_DT = 0.05;
/** The finger's trail: points this recent are drawn. */
const TRAIL_S = 0.12;

interface Junk {
  id: number;
  kind: JunkKind;
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  landY: number;
}

interface Half {
  view: Container;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  t: number;
}

interface Bit {
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  drag: number;
  t: number;
  life: number;
}

interface Pop {
  view: Text;
  t: number;
  life: number;
}

/**
 * One half of a cut piece: the piece's drawing clipped to one side of the
 * cut line, with a white cut edge. Halves flutter as they fall by squashing
 * across the cut, which reads as a flat sheet turning over.
 */
function half(kind: JunkKind, angle: number, side: 1 | -1, u: number): Container {
  const c = new Container();
  const inner = new Container();
  inner.rotation = -angle;
  inner.addChild(drawJunk(new Graphics(), kind));
  const mask = new Graphics().rect(-60, side > 0 ? 0 : -60, 120, 60).fill(0xffffff);
  const edge = new Graphics().moveTo(-24, 0).lineTo(24, 0).stroke({ width: 2.5, color: 0xffffff });
  c.addChild(inner, mask, edge);
  c.mask = mask;
  c.rotation = angle;
  c.scale.set(u);
  return c;
}

export async function startCutter(o: CutterOptions): Promise<CutterGame> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const u = Math.min(W / 360, H / 700);

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  const scene = new Container();
  const words = new Container();
  const hud = new Container();
  stage.addChild(scene, words, hud);

  // ---- A night kitchen: dark tiles, a counter, the plate on it. ----
  const back = new Graphics();
  const edge = 24;
  const bands = 20;
  for (let i = 0; i < bands; i++) {
    const p = i / (bands - 1);
    const c = (Math.round(lerp(0x1c, 0x2e, p)) << 16) | (Math.round(lerp(0x10, 0x1a, p)) << 8) | Math.round(lerp(0x26, 0x22, p));
    back.rect(-edge, (i * H) / bands - (i === 0 ? edge : 0), W + edge * 2, H / bands + 1 + (i === 0 || i === bands - 1 ? edge : 0)).fill(c);
  }
  const tile = 40 * u;
  for (let x = 0; x < W; x += tile) back.rect(x, 0, 1, H * 0.78).fill({ color: 0xffffff, alpha: 0.04 });
  for (let y = 0; y < H * 0.78; y += tile) back.rect(0, y, W, 1).fill({ color: 0xffffff, alpha: 0.04 });
  const counterY = H * (600 / 700);
  back.rect(-edge, counterY - 8 * u, W + edge * 2, 10 * u).fill(0x5a3a22);
  back.rect(-edge, counterY, W + edge * 2, H - counterY + edge).fill(0x2a1a10);
  const plate = drawPlate(new Graphics());
  const plateAt = { x: W / 2, y: counterY - 6 * u };
  plate.position.set(plateAt.x, plateAt.y);
  plate.scale.set(1.3 * u);
  scene.addChild(back, plate);

  const imp = new Container();
  const impBody = drawCraving(new Graphics());
  imp.addChild(impBody);
  const junkLayer = new Container();
  const halvesLayer = new Container();
  const bitsLayer = new Container();
  const trail = new Graphics();
  scene.addChild(imp, junkLayer, halvesLayer, bitsLayer, trail);

  // ---- HUD: ten slots under the title, one lit per cut. ----
  const meter = new Graphics();
  const slot = 14 * u;
  const meterW = CUTS_TO_POP * slot + (CUTS_TO_POP - 1) * 4 * u;
  const meterX = W / 2 - meterW / 2;
  const meterY = o.hudTop + 10;
  const hint = bigText('SWIPE TO CUT', 18 * u, 0xffffff, 0x000000, 18 * u * 0.18);
  hint.position.set(W / 2, H * (520 / 700));
  hud.addChild(meter, hint);

  // ---- State ----
  const hoverY = Math.max(H * 0.24, meterY + 110 * u);
  const cr = { x: W / 2, y: hoverY, t: 0, cuts: 0, state: 'alive' as 'alive' | 'deflating' | 'popped' | 'rising', timer: 0, flinch: 0 };
  let junk: Junk[] = [];
  let halves: Half[] = [];
  let bits: Bit[] = [];
  let pops: Pop[] = [];
  let points: { x: number; y: number; t: number }[] = [];
  let nextThrow = FIRST_THROW_S;
  let thrown = 0;
  let cutsTotal = 0;
  let popsTotal = 0;
  let landed = 0;
  let shake = 0;
  let clock = 0;
  let last = performance.now();
  let raf = 0;
  let stopped = false;
  let finger: (Point & { t: number }) | null = null;

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, jp: boolean, life: number, rot = 0) => {
    const t = bigText(text, size * u, fill, stroke, size * u * 0.18, jp ? JAPANESE : undefined);
    t.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    t.rotation = rot;
    words.addChild(t);
    pops.push({ view: t, t: 0, life });
  };

  /** White sparks and paper scraps: the clean choice, no blood. */
  const sparks = (x: number, y: number, angle: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = angle + (i % 2 ? Math.PI / 2 : -Math.PI / 2) + (Math.random() - 0.5) * 1.1;
      const v = lerp(140, 420, Math.random()) * u;
      const view = new Graphics().rect(-1, -5, 2, 10).fill(0xffffff);
      view.rotation = a + Math.PI / 2;
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: 0, g: 300 * u, drag: 3, t: 0, life: lerp(0.2, 0.4, Math.random()) });
    }
    const flash = new Graphics();
    rays(flash, 0, 0, 0xffffff, 10, 4 * u, 34 * u);
    flash.position.set(x, y);
    bitsLayer.addChild(flash);
    bits.push({ view: flash, x, y, vx: 0, vy: 0, vr: 0, g: 0, drag: 0, t: 0, life: 0.12 });
  };

  const confetti = (x: number, y: number, n: number) => {
    const colours = [0xffffff, 0xffe066, 0xff6fae, 0x7fdcff, 0x8cff8c, DIET_AMBER];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = lerp(160, 620, Math.random()) * u;
      const r = lerp(3, 7, Math.random()) * u;
      const view = new Graphics().rect(-r, -r * 0.6, r * 2, r * 1.2).fill(colours[i % colours.length]!);
      view.rotation = Math.random() * Math.PI;
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * u, vr: Math.random() * 16 - 8, g: 360 * u, drag: 1.4, t: 0, life: lerp(1.4, 2.4, Math.random()) });
    }
  };

  const cut = (j: Junk, swipe: Point) => {
    const angle = Math.atan2(swipe.y, swipe.x);
    const [va, vb] = partVelocities({ x: j.vx / u, y: j.vy / u }, swipe);
    for (const [side, v] of [
      [1, vb],
      [-1, va],
    ] as const) {
      const view = half(j.kind, angle, side, u);
      view.position.set(j.x, j.y);
      halvesLayer.addChild(view);
      halves.push({ view, x: j.x, y: j.y, vx: v.x * u, vy: v.y * u, vr: side * 3, t: 0 });
    }
    j.view.destroy();
    sparks(j.x, j.y, angle, 12);
    play('slice');
    shake = Math.max(shake, 3);
    cutsTotal++;
    if (cutsTotal % 3 === 1) pop('スパッ', j.x, j.y - 40 * u, 26, 0xffffff, 0x000000, true, 0.5, Math.random() * 0.4 - 0.2);
    if (cr.state !== 'alive') return;
    const r = afterCut(cr.cuts);
    cr.cuts = r.cuts;
    cr.flinch = 1;
    if (r.deflate) {
      cr.state = 'deflating';
      cr.timer = DEFLATE_S;
      play('deflate');
      pop('プシュー', cr.x, cr.y + 90 * u, 28, 0xffffff, 0x000000, true, DEFLATE_S, -0.1);
    }
  };

  const swipeTo = (to: Point & { t: number }) => {
    const from = finger;
    finger = to;
    points.push({ x: to.x, y: to.y, t: clock });
    if (!from) return;
    // Speed in phone units, so a swipe feels the same on any screen.
    const a = { x: from.x / u, y: from.y / u };
    const b = { x: to.x / u, y: to.y / u };
    if (!isSlash(a, b, (to.t - from.t) / 1000)) return;
    const swipe = { x: b.x - a.x, y: b.y - a.y };
    for (const j of junk) if (cutsThrough(a, b, { x: j.x / u, y: j.y / u }, JUNK_RADIUS)) cut(j, swipe);
    junk = junk.filter((j) => !j.view.destroyed);
  };

  /** One piece of a volley of n: from alternate hands, aimed across the plate so the pieces spread. */
  const throwOne = (i: number, n: number) => {
    const kind = junkAt(thrown++);
    const view = drawJunk(new Graphics(), kind);
    view.scale.set(u);
    const from = { x: cr.x + (thrown % 2 ? -70 : 70) * u, y: cr.y - 10 * u };
    const to = { x: plateAt.x + (n > 1 ? lerp(-50, 50, i / (n - 1)) : 0) * u + (Math.random() * 16 - 8) * u, y: plateAt.y - 14 * u };
    const v = lob(from, to, lerp(FLIGHT_S[0], FLIGHT_S[1], Math.random()), GRAVITY * u);
    view.position.set(from.x, from.y);
    junkLayer.addChild(view);
    junk.push({ id: thrown, kind, view, x: from.x, y: from.y, vx: v.x, vy: v.y, spin: (Math.random() < 0.5 ? -1 : 1) * SPIN, landY: to.y });
    cr.flinch = Math.max(cr.flinch, 0.4);
    play('whoosh');
  };

  const report = () => {
    const d = host.dataset;
    d.state = cr.state;
    d.cuts = String(cr.cuts);
    d.cutsTotal = String(cutsTotal);
    d.pops = String(popsTotal);
    d.thrown = String(thrown);
    d.landed = String(landed);
    d.halves = String(halves.length);
    d.craving = `${Math.round(cr.x)},${Math.round(cr.y)}`;
    d.junk = junk.map((j) => `${j.kind}:${Math.round(j.x)},${Math.round(j.y)},${Math.round(j.vx)},${Math.round(j.vy)}`).join(' ');
    d.scaleY = imp.scale.y.toFixed(2);
  };

  const frame = () => {
    const now = performance.now();
    const dt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    clock += dt;

    // The Craving bobs and sways; a cut makes it flinch.
    cr.t += dt;
    cr.x = W / 2 + Math.sin(cr.t * 0.8) * W * 0.18;
    cr.y = hoverY + Math.sin(cr.t * 2.1) * 8 * u;
    cr.flinch = Math.max(0, cr.flinch - dt * 4);
    let sx = 1;
    let sy = 1;
    if (cr.state === 'alive') {
      nextThrow -= dt;
      if (nextThrow <= 0) {
        const n = volleySize(cr.cuts);
        for (let i = 0; i < n; i++) throwOne(i, n);
        nextThrow = throwGap(cr.cuts);
      }
      sx = 1 + cr.flinch * 0.12;
      sy = 1 - cr.flinch * 0.1;
    } else if (cr.state === 'deflating') {
      cr.timer -= dt;
      // Sagging flat and wobbling as the air goes out.
      const p = 1 - cr.timer / DEFLATE_S;
      sx = lerp(1, 0.7, p) + Math.sin(p * 30) * 0.06;
      sy = lerp(1, 0.35, p);
      if (cr.timer <= 0) {
        cr.state = 'popped';
        cr.timer = RESPAWN_S;
        popsTotal++;
        play('pop');
        shake = 12;
        confetti(cr.x, cr.y, 90);
        sparks(cr.x, cr.y, 0, 16);
        pop('パンッ', W / 2, hoverY - 30 * u, 44, 0xffffff, 0x000000, true, 1.1, 0.08);
        pop('CRAVING CUT', W / 2, hoverY + 30 * u, 30, DIET_AMBER, 0x000000, false, 1.6, -0.06);
      }
    } else if (cr.state === 'popped') {
      cr.timer -= dt;
      if (cr.timer <= 0) {
        cr.state = 'rising';
        cr.timer = PUFF_S;
        cr.cuts = 0;
        play('puff');
      }
    } else {
      cr.timer -= dt;
      // Puffing back up: overshoots, then settles.
      const p = clamp(1 - cr.timer / PUFF_S);
      sx = sy = easeOutBack(p);
      if (cr.timer <= 0) {
        cr.state = 'alive';
        nextThrow = FIRST_THROW_S;
        pop('MORE!', cr.x, cr.y - 110 * u, 20, 0xffffff, 0x000000, false, 1);
      }
    }
    imp.visible = cr.state !== 'popped';
    imp.position.set(cr.x, cr.y + (1 - sy) * 60 * u);
    imp.scale.set(u * sx, u * sy);

    for (const j of junk) {
      j.vy += GRAVITY * u * dt;
      j.x += j.vx * dt;
      j.y += j.vy * dt;
      j.view.rotation += j.spin * dt;
      j.view.position.set(j.x, j.y);
      // A piece that reaches the plate lands with a plop and fades in a white puff; nothing is lost for it.
      if (j.vy > 0 && j.y >= j.landY) {
        landed++;
        play('plop');
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI * (0.1 + 0.8 * (i / 5));
          const view = new Graphics().circle(0, 0, 6 * u).fill({ color: 0xffffff, alpha: 0.7 });
          bitsLayer.addChild(view);
          bits.push({ view, x: j.x, y: j.y, vx: Math.cos(a) * 60 * u, vy: Math.sin(a) * 60 * u, vr: 0, g: 0, drag: 2, t: 0, life: 0.4 });
        }
        j.view.destroy();
      }
    }
    junk = junk.filter((j) => !j.view.destroyed);

    for (const h of halves) {
      h.t += dt;
      h.vy += GRAVITY * u * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.view.position.set(h.x, h.y);
      h.view.rotation += h.vr * dt;
      // Paper-flat: the half turns over like a sheet as it falls.
      h.view.scale.set(u, u * (0.35 + 0.65 * Math.abs(Math.cos(h.t * 7))));
      h.view.alpha = clamp(1.6 - h.t);
      if (h.t > 1.6 || h.y > H + 80) h.view.destroy({ children: true });
    }
    halves = halves.filter((h) => !h.view.destroyed);

    for (const b of bits) {
      b.t += dt;
      b.vx *= Math.max(0, 1 - b.drag * dt);
      b.vy = b.vy * Math.max(0, 1 - b.drag * dt) + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.view.position.set(b.x, b.y);
      b.view.rotation += b.vr * dt;
      // Confetti flutters: it turns over as it drifts down.
      if (b.vr) b.view.scale.y = Math.cos(b.t * b.vr);
      b.view.alpha = Math.min(1, (1 - b.t / b.life) * 2);
      if (b.t >= b.life) b.view.destroy();
    }
    bits = bits.filter((b) => b.t < b.life);

    for (const p of pops) {
      p.t += dt;
      p.view.scale.set(p.t < 0.12 ? lerp(1.9, 1, easeOutBack(p.t / 0.12)) : 1);
      p.view.y -= 16 * u * dt;
      p.view.alpha = p.t > p.life * 0.7 ? clamp(1 - (p.t - p.life * 0.7) / (p.life * 0.3)) : 1;
      if (p.t >= p.life) p.view.destroy();
    }
    pops = pops.filter((p) => p.t < p.life);

    // The finger's trail: a white blade that tapers to its tail.
    points = points.filter((q) => clock - q.t <= TRAIL_S);
    trail.clear();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const w = (i / points.length) * 9 * u;
      trail.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: w, color: 0xffffff, cap: 'round', alpha: 0.9 });
    }

    meter.clear();
    if (cr.state === 'alive' || cr.state === 'deflating') {
      for (let i = 0; i < CUTS_TO_POP; i++) {
        const x = meterX + i * (slot + 4 * u);
        meter.roundRect(x, meterY, slot, 8 * u, 3 * u).fill(i < cr.cuts ? DIET_AMBER : { color: 0x000000, alpha: 0.5 });
      }
    }
    hint.visible = cutsTotal === 0;

    stage.position.set((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    shake = Math.max(0, shake - dt * 40);
    app.render();
    report();
    if (!stopped) raf = requestAnimationFrame(frame);
  };

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    finger = null;
    swipeTo({ x: e.clientX, y: e.clientY, t: performance.now() });
  };
  const onMove = (e: PointerEvent) => {
    if (!finger) return;
    swipeTo({ x: e.clientX, y: e.clientY, t: performance.now() });
  };
  const onUp = () => {
    sound.unlock();
    finger = null;
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  report();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
