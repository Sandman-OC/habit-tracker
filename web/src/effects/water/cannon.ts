import { ColorMatrixFilter, Container, Graphics, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { DeformBody } from '../fight/body.ts';
import { bigText, clamp, easeOutBack, getPixi, HEAVY, inkMatrix, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import type { Loop, Sound } from '../sound.ts';
import { DROUGHT_GHOUL, drawSoaked, GHOUL_TARGETS } from './ghoul.ts';
import { aimFrom, beatOf, PRESSURE_PER_S, psiOf, RESPAWN_S, RISE_S, streamHit, swellOf } from './rules.ts';
import { drop } from './tidal.ts';

/**
 * Tidal Cannon: hold anywhere to spray, drag to aim the stream at the Drought
 * Ghoul. Every second on target builds pressure, shown on the PSI gauge; the
 * ghoul soaks, swells and wobbles on the fight's bending body, gurgles with an
 * impact frame at each third, and at full pressure bursts into water, clay
 * chunks and white sparks. A new ghoul climbs out of the ground a few seconds
 * later. There is no score and no timer: it plays as long as you like.
 *
 * Time comes from requestAnimationFrame's clock, as in the fight, so a test
 * that controls the page clock can step it frame by frame.
 */

export interface CannonOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface Cannon {
  stop(): void;
}

/** The burst holds still this long before the pieces fly: the hit-stop. */
const BURST_STOP_MS = 120;
/** A glug sound and a wobble of the body every this many seconds on target. */
const GLUG_EVERY_S = 0.22;
const TAUNT_EVERY_S = 5;

interface Bit {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  age: number;
  spin: number;
  /** Chunks stop where they land and lie there until they fade. */
  floor: number | null;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

export async function startCannon(o: CannonOptions): Promise<Cannon> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const minSide = Math.min(W, H);

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout: the ghoul in the middle of a dusk wasteland, the cannon at the bottom. ----
  const horizon = H * 0.66;
  const feetY = H * 0.62;
  const scale = (H * 0.33) / DROUGHT_GHOUL.height;
  const nozzleBase = { x: W / 2, y: H * 0.9 };
  const barrel = minSide * 0.15;

  const scene = new Container();
  const back = new Container();
  const impact = new Graphics();
  const ghoulLayer = new Container();
  const stream = new Graphics();
  const fx = new Container();
  const gun = new Graphics();
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, impact, ghoulLayer, fx, stream, gun);
  stage.addChild(scene, words, hud);

  const sky = verticalGradient(W, H, [
    [0, '#1d0b1a'],
    [0.55, '#6b2f17'],
    [0.659, '#a8521f'],
    [0.66, '#3a2414'],
    [1, '#1e130b'],
  ]);
  const land = new Graphics();
  land.circle(W * 0.8, H * 0.52, minSide * 0.13).fill({ color: 0xffaa50, alpha: 0.35 });
  // Parched ground: dark cracks across the dirt.
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * W;
    const y = lerp(horizon + 4, H, Math.random());
    land.moveTo(x, y)
      .lineTo(x + (Math.random() - 0.5) * 80, y + (Math.random() - 0.5) * 28)
      .lineTo(x + (Math.random() - 0.5) * 140, y + (Math.random() - 0.5) * 40)
      .stroke({ width: 1.5, color: 0x000000, alpha: 0.4 });
  }
  back.addChild(sky, land);

  const shadow = new Graphics().ellipse(0, 0, 70 * scale, 9).fill({ color: 0x000000, alpha: 0.45 });
  shadow.y = feetY + 4;
  const body = new DeformBody(app, DROUGHT_GHOUL);
  const skin = body.addSkin(drawSoaked);
  skin.alpha = 0;
  const blisters = new Graphics();
  body.view.addChild(blisters);
  ghoulLayer.addChild(shadow, body.view);

  // ---- HUD: title, PSI gauge, hint ----
  const title = bigText('TIDAL CANNON', Math.min(W * 0.055, 22), 0xffffff, 0x000000, 4);
  title.anchor.set(0, 0.5);
  title.position.set(16, 30);
  const sub = bigText('vs THE DROUGHT GHOUL', Math.min(W * 0.032, 13), 0xbfeaff, 0x000000, 3);
  sub.anchor.set(0, 0.5);
  sub.position.set(18, 54);
  const gaugeX = 16;
  const gaugeW = 16;
  const gaugeTop = H * 0.62;
  const gaugeH = H * 0.24;
  const gaugeBack = new Graphics().roundRect(gaugeX - 3, gaugeTop - 3, gaugeW + 6, gaugeH + 6, 9).fill({ color: 0x000000, alpha: 0.6 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
  // Tick marks at each third: the beats.
  for (let i = 1; i < 3; i++) gaugeBack.moveTo(gaugeX - 3, gaugeTop + (gaugeH * i) / 3).lineTo(gaugeX + gaugeW + 7, gaugeTop + (gaugeH * i) / 3).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
  const gaugeFill = new Graphics();
  const psiText = bigText('0', 18, 0xffffff, 0x000000, 4);
  psiText.anchor.set(0, 0.5);
  psiText.position.set(gaugeX + gaugeW + 10, gaugeTop + gaugeH);
  const psiLabel = bigText('PSI', 12, 0xcfe9ff, 0x000000, 3);
  psiLabel.position.set(gaugeX + gaugeW / 2, gaugeTop + gaugeH + 20);
  const hint = bigText('HOLD AND DRAG', Math.min(W * 0.045, 18), 0xffffff, 0x000000, 4);
  hint.position.set(W / 2, H * 0.74);
  hud.addChild(title, sub, gaugeBack, gaugeFill, psiText, psiLabel, hint);

  // ---- State ----
  type Phase = 'standing' | 'burst' | 'rising';
  let phase: Phase = 'rising';
  let pressure = 0;
  let beat = 0;
  let bursts = 0;
  let rise = 0;
  let respawnLeft = 0;
  let world = 0;
  let shake = 0;
  let hitStopUntil = 0;
  let impactFrames = 0;
  let impactInvert = false;
  let impactAt = { x: W / 2, y: H / 2 };
  let glugIn = 0;
  let tauntIn = TAUNT_EVERY_S;
  let tauntIndex = 0;
  let ghoulX = W / 2;
  let swell = 1;
  let finger: { id: number; x: number; y: number } | null = null;
  let hiss: Loop | null = null;
  let hitting = false;
  let stopped = false;
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const blisterList: { x: number; y: number; r: number }[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number }[] = [];
  const ink = new ColorMatrixFilter();

  /** A drawing point of the ghoul, in screen pixels, where it stands and swells now. */
  const toScreen = (dx: number, dy: number) => {
    const sy = 1 + (swell - 1) * 0.6;
    return {
      x: ghoulX + (dx - DROUGHT_GHOUL.width / 2) * scale * swell,
      y: feetY + (1 - rise) * H * 0.3 - (DROUGHT_GHOUL.height - dy) * scale * sy,
    };
  };
  const toDrawing = (x: number, y: number) => {
    const sy = 1 + (swell - 1) * 0.6;
    return {
      x: (x - ghoulX) / (scale * swell) + DROUGHT_GHOUL.width / 2,
      y: DROUGHT_GHOUL.height - (feetY + (1 - rise) * H * 0.3 - y) / (scale * sy),
    };
  };
  const nozzle = (dir: { x: number; y: number }) => ({ x: nozzleBase.x + dir.x * barrel, y: nozzleBase.y + dir.y * barrel });

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    // The pop-in starts larger than the word; capped so even that first frame, which hit-stop holds, stays inside the screen.
    const pop = Math.min(opts.pop ?? 1.8, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -30, pop });
  };

  const spawn = (x: number, y: number, n: number, k: { a?: number; spread?: number; v0: number; v1: number; colours: number[]; r0: number; r1: number; gravity: number; life: number; shape: 'drop' | 'chunk' | 'spark'; floor?: boolean }) => {
    for (let i = 0; i < n; i++) {
      const a = k.a === undefined ? -Math.PI * Math.random() : k.a + (Math.random() - 0.5) * 2 * (k.spread ?? 0.5);
      const v = lerp(k.v0, k.v1, Math.random()) * (minSide / 393);
      const r = lerp(k.r0, k.r1, Math.random());
      const colour = k.colours[i % k.colours.length]!;
      const g = new Graphics();
      if (k.shape === 'drop') drop(g, 0, 0, r);
      else if (k.shape === 'chunk') g.poly([-r, -r * 0.6, r * 0.8, -r, r, r * 0.5, -r * 0.4, r]);
      else g.poly([0, -r * 3, r * 0.5, 0, 0, r * 3, -r * 0.5, 0]);
      g.fill(colour);
      if (k.shape === 'chunk') g.stroke({ width: 1.5, color: 0x1a0d05 });
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: k.gravity, life: k.life * (0.7 + Math.random() * 0.6), age: 0, spin: (Math.random() - 0.5) * 12, floor: k.floor ? horizon + Math.random() * (H - horizon) * 0.5 : null });
    }
  };

  const flashImpact = (x: number, y: number, frames: number) => {
    impactFrames = frames;
    impactAt = { x, y };
    impactInvert = !impactInvert;
  };

  const shockwave = (x: number, y: number, big: boolean) => {
    const f = new ShockwaveFilter({ center: { x, y }, amplitude: big ? 40 : 20, wavelength: big ? 180 : 110, speed: big ? 1300 : 800, brightness: 1.2, radius: -1, time: 0 });
    shockwaves.push({ f, start: world, ms: big ? 0.8 : 0.45 });
  };

  const burst = (now: number) => {
    phase = 'burst';
    bursts++;
    respawnLeft = RESPAWN_S;
    hitStopUntil = now + BURST_STOP_MS;
    const c = toScreen(GHOUL_TARGETS[0]!.x, GHOUL_TARGETS[0]!.y);
    flashImpact(c.x, c.y, 3);
    shockwave(c.x, c.y, true);
    shake = Math.max(shake, 16);
    body.view.visible = false;
    shadow.visible = false;
    blisterList.length = 0;
    // Clean, as chosen for every activity: water, dry clay and white sparks, no blood.
    spawn(c.x, c.y - 20, 70, { v0: 200, v1: 720, colours: [0x3fa9ff, 0xbfeaff, 0xffffff], r0: 2, r1: 6, gravity: 900, life: 1.2, shape: 'drop' });
    spawn(c.x, c.y - 20, 26, { v0: 150, v1: 520, colours: [0x6b4a2b, 0x8a6238, 0x4a3320], r0: 4, r1: 9, gravity: 1100, life: 3, shape: 'chunk', floor: true });
    spawn(c.x, c.y - 20, 24, { a: 0, spread: Math.PI, v0: 300, v1: 800, colours: [0xffffff, 0xfff6d0], r0: 1.5, r1: 3, gravity: 0, life: 0.35, shape: 'spark' });
    floatText('パァンッ', Math.min(W * 0.17, 68), 0xffffff, 0x0a3d91, W / 2, H * 0.3, 1.4, { jp: true, vy: -10, pop: 1.8, rot: -0.12 });
    floatText('HYDRATED', Math.min(W * 0.06, 24), 0xbfeaff, 0x062a6b, W / 2, H * 0.38, 1.4, { vy: -10, pop: 1.4, rot: 0 });
    sound.layer([
      { cue: 'splash', at: 0 },
      { cue: 'boom', at: 0 },
      { cue: 'bubbles', at: 160 },
    ]);
    hiss?.stop();
    hiss = null;
    host.dataset.bursts = String(bursts);
  };

  // ---- Input: a finger anywhere sprays toward itself ----
  const toLocal = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    if (finger) return;
    finger = { id: e.pointerId, ...toLocal(e) };
    host.setPointerCapture?.(e.pointerId);
    hiss = sound.spray();
  };
  const onMove = (e: PointerEvent) => {
    if (!finger || e.pointerId !== finger.id) return;
    Object.assign(finger, toLocal(e));
  };
  const onUp = (e: PointerEvent) => {
    if (!finger || e.pointerId !== finger.id) return;
    finger = null;
    hiss?.stop();
    hiss = null;
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  let last = performance.now();
  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const dt = now < hitStopUntil ? 0 : realDt;
    world += dt;
    const filters: Filter[] = [];

    // The ghoul: rise, drift side to side so the stream must follow it, or lie in pieces.
    if (phase === 'rising') {
      rise = Math.min(1, rise + dt / RISE_S);
      if (rise >= 1) phase = 'standing';
    } else if (phase === 'burst') {
      // The gauge drains while the pieces fall.
      pressure = Math.max(0, pressure - dt * 1.25);
      respawnLeft -= dt;
      if (respawnLeft <= 0) {
        phase = 'rising';
        rise = 0;
        pressure = 0;
        beat = 0;
        swell = 1;
        skin.alpha = 0;
        body.view.visible = true;
        shadow.visible = true;
        floatText('AGAIN', Math.min(W * 0.06, 24), 0xffffff, 0x5a2e14, W / 2, H * 0.2, 1.2, { vy: -10, pop: 1.4, rot: 0 });
      }
    }
    ghoulX = W / 2 + W * 0.2 * Math.sin(world * 0.7) + W * 0.04 * Math.sin(world * 1.9);
    swell = swellOf(pressure) * (1 + (phase === 'standing' ? Math.sin(world * 30) * 0.02 * pressure : 0));

    // The stream.
    hitting = false;
    stream.clear();
    const aim = aimFrom(nozzleBase, finger ?? { x: W / 2, y: feetY - 150 * scale });
    const tip = nozzle(aim);
    if (finger) {
      const targets = phase === 'standing' ? GHOUL_TARGETS.map((t) => ({ ...toScreen(t.x, t.y), r: t.r * scale * (swell + 1 + (swell - 1) * 0.6) * 0.5 })) : [];
      const hit = streamHit(tip, aim, targets);
      const end = hit ?? { x: tip.x + aim.x * H * 1.5, y: tip.y + aim.y * H * 1.5 };
      const wob = Math.sin(world * 60) * 2;
      stream.moveTo(tip.x, tip.y).lineTo(end.x, end.y).stroke({ width: 16 + wob, color: 0x3fa9ff, alpha: 0.85, cap: 'round' });
      stream.moveTo(tip.x, tip.y).lineTo(end.x, end.y).stroke({ width: 6, color: 0xeafaff, cap: 'round' });
      if (Math.random() < 0.6) spawn(tip.x, tip.y, 1, { a: Math.atan2(aim.y, aim.x), spread: 0.25, v0: 200, v1: 420, colours: [0xbfeaff], r0: 1, r1: 2.2, gravity: 400, life: 0.4, shape: 'drop' });
      if (hit && dt > 0) {
        hitting = true;
        pressure = Math.min(1, pressure + dt * PRESSURE_PER_S);
        hiss?.set(pressure);
        spawn(hit.x, hit.y, 3, { a: Math.atan2(-aim.y, -aim.x), spread: 0.9, v0: 120, v1: 380, colours: [0x9fdcff, 0x3fa9ff, 0xffffff], r0: 1.5, r1: 4, gravity: 700, life: 0.6, shape: 'drop' });
        const d = toDrawing(hit.x, hit.y);
        // A blister swells where the water soaks in.
        let b = blisterList.find((q) => Math.hypot(q.x - d.x, q.y - d.y) < 26);
        if (!b && blisterList.length < 9) {
          b = { x: d.x, y: d.y, r: 2 };
          blisterList.push(b);
        }
        if (b) b.r = Math.min(26, b.r + dt * 26);
        glugIn -= dt;
        if (glugIn <= 0) {
          glugIn = GLUG_EVERY_S;
          body.punch({ x: d.x, y: d.y, dir: aim, force: 0.3 + 0.5 * pressure }, now);
          sound.layer([{ cue: 'glug', at: 0 }]);
        }
        const nextBeat = beatOf(pressure);
        if (pressure >= 1) burst(now);
        else if (nextBeat > beat) {
          beat = nextBeat;
          flashImpact(hit.x, hit.y, 2);
          shockwave(hit.x, hit.y, false);
          shake = Math.max(shake, 6);
          const head = toScreen(GHOUL_TARGETS[1]!.x, GHOUL_TARGETS[1]!.y);
          floatText('ゴボッ', Math.min(W * 0.09, 34), 0xbfeaff, 0x062a6b, head.x + (Math.random() - 0.5) * 100, head.y - 50, 0.9, { jp: true });
          sound.layer([{ cue: 'don', at: 0 }]);
          host.dataset.beats = String(Number(host.dataset.beats ?? 0) + 1);
        }
      }
    }

    // Taunts while it stands dry.
    if (phase === 'standing' && pressure === 0) {
      tauntIn -= dt;
      if (tauntIn <= 0) {
        tauntIn = TAUNT_EVERY_S;
        const head = toScreen(GHOUL_TARGETS[1]!.x, GHOUL_TARGETS[1]!.y);
        floatText(DROUGHT_GHOUL.taunts[tauntIndex++ % DROUGHT_GHOUL.taunts.length]!, Math.min(W * 0.045, 18), 0xffe0b0, 0x000000, head.x, head.y - 60, 1.8, { vy: -12, pop: 1.2, rot: 0 });
      }
    }

    // The body: soaked skin fades in, it swells (wider than taller) and bends from the glugs.
    body.update(dt, now, phase === 'standing' ? 0.012 * Math.sin(world * 2.2) : 0);
    // Tan clay under half-strength blue reads as grey, so the blue skin is whole by 40% pressure and the rest is swelling.
    skin.alpha = clamp(pressure / 0.4);
    body.view.scale.set(scale * swell, scale * (1 + (swell - 1) * 0.6));
    body.view.position.set(ghoulX + (phase === 'standing' && pressure > 0.66 ? (Math.random() - 0.5) * 6 * pressure : 0), feetY + (1 - rise) * H * 0.3);
    body.view.alpha = phase === 'rising' ? rise : 1;
    shadow.x = ghoulX;
    shadow.scale.set(swell * rise, 1);
    blisters.clear();
    for (const b of blisterList) {
      const lx = b.x - DROUGHT_GHOUL.width / 2;
      const ly = b.y - DROUGHT_GHOUL.height;
      const k = b.r / 26;
      blisters.circle(lx, ly, b.r * 0.75).fill({ color: k > 0.5 ? 0xd9f3ff : 0x8fc6ee, alpha: 0.9 });
      blisters.circle(lx - b.r * 0.25, ly - b.r * 0.25, b.r * 0.2).fill({ color: 0xffffff, alpha: 0.7 });
    }

    // The cannon: a steel barrel turned along the aim, on a dark mount.
    const ang = Math.atan2(aim.y, aim.x);
    gun.clear();
    gun.position.set(nozzleBase.x, nozzleBase.y);
    gun.rotation = ang;
    gun.roundRect(-barrel * 0.25, -minSide * 0.035, barrel * 1.15, minSide * 0.07, 6).fill(0x8f9aa8).stroke({ width: 3, color: 0x000000 });
    gun.rect(barrel * 0.7, -minSide * 0.024, barrel * 0.3, minSide * 0.048).fill(0x3fa9ff).stroke({ width: 2, color: 0x000000 });
    gun.circle(0, 0, minSide * 0.055).fill(0x2b3440).stroke({ width: 3, color: 0x000000 });
    gun.circle(0, 0, minSide * 0.02).fill(0x8f9aa8);

    // Flying water, chunks and sparks.
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        b.g.destroy();
        bits.splice(i, 1);
        continue;
      }
      if (b.floor === null || b.y < b.floor) {
        b.vy += b.gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.g.rotation = b.vx || b.vy ? Math.atan2(b.vy, b.vx) + Math.PI / 2 : 0;
        if (b.floor !== null && b.y >= b.floor) b.y = b.floor;
      }
      b.g.position.set(b.x, b.y);
      b.g.alpha = clamp(1 - (b.age / b.life - 0.7) / 0.3);
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      f.age += realDt;
      const p = f.age / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y += f.vy * realDt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i]!;
      const secs = world - s.start;
      if (secs >= s.ms) {
        shockwaves.splice(i, 1);
        continue;
      }
      s.f.time = secs;
      filters.push(s.f);
    }

    // Impact frame: a few rendered frames of pure black and white, with impact lines from the hit.
    impact.clear();
    if (impactFrames > 0) {
      const invert = impactFrames % 2 === 0 ? impactInvert : !impactInvert;
      ink.matrix = inkMatrix(invert);
      filters.push(ink);
      const diag = Math.hypot(W, H);
      for (let j = 0; j < 22; j++) {
        const a = (j / 22) * Math.PI * 2 + impactFrames * 0.4;
        impact.poly([impactAt.x, impactAt.y, impactAt.x + Math.cos(a - 0.05) * diag, impactAt.y + Math.sin(a - 0.05) * diag, impactAt.x + Math.cos(a + 0.05) * diag, impactAt.y + Math.sin(a + 0.05) * diag]).fill(0xffffff);
      }
      host.dataset.impact = invert ? 'white' : 'black';
      host.dataset.impactFrames = String(Number(host.dataset.impactFrames ?? 0) + 1);
      impactFrames--;
    } else {
      host.dataset.impact = '';
    }

    // The gauge: blue, turning red in the last third.
    gaugeFill.clear();
    const fillH = gaugeH * pressure;
    if (fillH > 0) gaugeFill.roundRect(gaugeX, gaugeTop + gaugeH - fillH, gaugeW, fillH, 7).fill(pressure > 0.66 ? 0xff2e4d : 0x3fa9ff);
    psiText.text = String(psiOf(pressure));
    psiText.y = gaugeTop + gaugeH - fillH;
    hint.visible = !finger && pressure === 0 && phase === 'standing';
    hint.alpha = 0.6 + 0.4 * Math.sin(world * 4);

    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 60);
    stage.position.set(sx, sy);
    scene.filters = filters;
    app.render();

    host.dataset.state = phase;
    host.dataset.pressure = pressure.toFixed(2);
    host.dataset.psi = String(psiOf(pressure));
    host.dataset.swell = swell.toFixed(2);
    host.dataset.spraying = finger ? '1' : '0';
    host.dataset.hitting = hitting ? '1' : '0';
    host.dataset.bursts = String(bursts);
    host.dataset.distortion = body.distortion.toFixed(2);
    host.dataset.hitstop = now < hitStopUntil ? '1' : '0';
    const belly = toScreen(GHOUL_TARGETS[0]!.x, GHOUL_TARGETS[0]!.y);
    host.dataset.ghoulX = String(Math.round(belly.x));
    host.dataset.ghoulY = String(Math.round(belly.y));
    host.dataset.cannonX = String(Math.round(nozzleBase.x));
    host.dataset.cannonY = String(Math.round(nozzleBase.y));
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.bursts = '0';

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      hiss?.stop();
      sound.stop();
      body.destroy();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
