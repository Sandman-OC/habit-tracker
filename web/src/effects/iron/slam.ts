import { ColorMatrixFilter, Container, Graphics, Text, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { DeformBody } from '../fight/body.ts';
import { bigText, clamp, easeOut, easeOutBack, getPixi, HEAVY, inkMatrix, JAPANESE, lerp } from '../kit.ts';
import type { Sound } from '../sound.ts';
import { crackPaths, drawBarbell, strokePaths, type Path } from './barbell.ts';
import { EXCUSE } from './excuse.ts';
import { crushForce, stepLift } from './rules.ts';

/**
 * Iron Slam: tap fast to press the barbell overhead, then swipe down to slam
 * it onto the Excuse, which squashes flat under an impact frame and springs
 * back up for another go. No score and no timer: it plays as long as you like.
 *
 * Time comes from requestAnimationFrame's clock, as in the fight, so a test
 * that controls the page clock can step it frame by frame. Fight time stops
 * during the hit-stop; the screen shake runs on real time through it.
 */

export interface SlamOptions {
  /** The element the canvas goes into; its data attributes report the state. */
  host: HTMLElement;
  plates: number;
  sound: Sound;
}

export interface Slam {
  stop(): void;
}

type Phase = 'lift' | 'ready' | 'drop' | 'crushed' | 'rise';

const HIT_STOP_MS = 120;
const IMPACT_FRAMES = 3;
/** How long the Excuse lies flat under the bar before it peels back up. */
const CRUSHED_MS = 1600;
const RISE_MS = 350;
/** A swipe this far down, in screen points, slams the bar. */
const SWIPE_PX = 40;
const TAUNT_EVERY_S = 2.8;
const ORANGE = 0xff5a1f;
const GOLD = 0xffcc33;
const SKIN = 0xe0b48a;
const PAPER_SCRAP = 0xf4f1e8;

interface Floater {
  view: Container;
  born: number;
  life: number;
  vy: number;
  pop: number;
}

interface Scrap {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  t: number;
  life: number;
  floor: number;
  landed: boolean;
}

export async function startSlam(o: SlamOptions): Promise<Slam> {
  const app = await getPixi();
  const { host, sound, plates } = o;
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

  // ---- Layout: the Excuse stands on the gym floor; the bar starts in your hands below it. ----
  const fighter = EXCUSE;
  const scale = Math.min((H * 0.36) / fighter.height, (W * 0.62) / fighter.width);
  const feetY = H * 0.7;
  const restY = H * 0.86;
  const topY = H * 0.2;
  const barLen = Math.min(W * 0.92, 380);
  const headTop = () => feetY - fighter.height * scale * body.heightFactor;

  // ---- Layers ----
  const scene = new Container();
  const back = new Graphics();
  const cracks = new Graphics();
  const scrapsG = new Graphics();
  const thugLayer = new Container();
  const fx = new Container();
  const barLayer = new Container();
  const impact = new Graphics();
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, cracks, thugLayer, scrapsG, fx, barLayer, impact);
  stage.addChild(scene, words, hud);

  // A gym at night: a dark wall with mirror panels, rubber floor.
  back.rect(0, 0, W, feetY).fill(0x16151d);
  back.rect(W * 0.04, H * 0.09, W * 0.92, feetY - H * 0.12).fill(0x22212c);
  for (let i = 0; i < 5; i++) back.moveTo(W * (0.11 + i * 0.19), H * 0.1).lineTo(W * (0.06 + i * 0.19), feetY - H * 0.04).stroke({ width: 2, color: 0xffffff, alpha: 0.06 });
  back.circle(W / 2, feetY - H * 0.2, H * 0.3).fill({ color: ORANGE, alpha: 0.06 });
  back.rect(0, feetY, W, H - feetY).fill(0x101016);
  for (let i = 0; i < 9; i++) back.moveTo((i * W) / 7, feetY).lineTo((i * W) / 7 - W * 0.09, H).stroke({ width: 2, color: 0x1d1d26 });
  back.moveTo(0, feetY).lineTo(W, feetY).stroke({ width: 3, color: 0x2f2640 });

  const body = new DeformBody(app, fighter);
  body.view.scale.set(scale);
  body.view.position.set(W / 2, feetY);
  thugLayer.addChild(body.view);
  const shadow = new Graphics().ellipse(0, 0, fighter.width * 0.45 * scale, 9).fill({ color: 0x000000, alpha: 0.5 });
  shadow.position.set(W / 2, feetY + 2);
  thugLayer.addChildAt(shadow, 0);

  // Speech bubble for the Excuse's lines.
  const bubble = new Container();
  const bubbleBg = new Graphics();
  const bubbleText = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: Math.min(W * 0.04, 16), fill: 0x111111, fontWeight: '900' } });
  bubbleText.anchor.set(0.5);
  bubble.addChild(bubbleBg, bubbleText);
  // Above the bar and arms so a raised arm never hides the line, under the impact frame.
  scene.addChildAt(bubble, scene.getChildIndex(impact));
  let tauntIndex = 0;
  const say = (text: string) => {
    bubbleText.text = text;
    const bw = bubbleText.width + 24;
    const bh = bubbleText.height + 14;
    bubbleBg
      .clear()
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2)
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      .poly([bw * 0.15, bh / 2 - 2, bw * 0.3, bh / 2 - 2, bw * 0.12, bh / 2 + 14])
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      .rect(bw * 0.15, bh / 2 - 6, bw * 0.15, 5)
      .fill(0xffffff);
    bubble.position.set(clamp(W / 2 - bw * 0.2, bw / 2 + 6, W - bw / 2 - 6), feetY - fighter.height * scale - bh / 2 - 16);
  };
  say(fighter.taunts[0]!);

  // The bar and your arms gripping it from below the screen.
  const arms = new Graphics();
  const bar = new Graphics();
  barLayer.addChild(arms, bar);

  // ---- HUD: plates, the lift meter, prompts ----
  const platesText = new Text({
    text: `${plates} PLATE${plates === 1 ? '' : 'S'} · ONE PER GYM SESSION THIS WEEK`,
    style: { fontFamily: HEAVY, fontSize: 11, fontStyle: 'italic', fill: 0xffd2bd, fontWeight: '900', letterSpacing: 0.5 },
  });
  platesText.anchor.set(0.5, 0);
  platesText.position.set(W / 2, Math.max(14, H * 0.03));
  const meter = new Graphics();
  const meterX = W - 22;
  const meterTop = H * 0.2;
  const meterH = H * 0.3;
  const prompt = bigText('TAP FAST TO LIFT', Math.min(W * 0.065, 26), 0xffffff, 0x000000, 5);
  prompt.position.set(W / 2, H * 0.5);
  const swipe = new Container();
  const swipeText = bigText('SWIPE DOWN', Math.min(W * 0.085, 34), GOLD, 0x000000, 6);
  const arrow = new Graphics()
    .poly([-16, 0, 16, 0, 16, 26, 30, 26, 0, 56, -30, 26, -16, 26])
    .fill(GOLD)
    .stroke({ width: 4, color: 0x000000 });
  arrow.position.set(0, 30);
  swipe.addChild(swipeText, arrow);
  swipe.position.set(W / 2, H * 0.5);
  swipe.visible = false;
  hud.addChild(platesText, meter, prompt, swipe);

  // ---- State ----
  let phase: Phase = 'lift';
  let lift = 0;
  let reps = 0;
  let pendingTaps = 0;
  let barY = restY;
  let barV = 0;
  let barKick = 0;
  let barAlpha = 1;
  let phaseAt = 0;
  let world = 0;
  let crushes = 0;
  let hitStopUntil = 0;
  let impactFrames = 0;
  let impactInvertFirst = false;
  let shake = 0;
  let nextTauntAt = TAUNT_EVERY_S;
  let swipeFrom: { id: number; y: number } | null = null;
  let crackPathsNow: Path[] = [];
  let crackAt = 0;
  let impactAt = { x: W / 2, y: feetY };
  const floaters: Floater[] = [];
  const scraps: Scrap[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number; ring: Graphics; x: number; y: number }[] = [];
  const ink = new ColorMatrixFilter();
  const force = crushForce(plates);
  let stopped = false;

  const report = () => {
    host.dataset.state = phase;
    host.dataset.lift = lift.toFixed(2);
    host.dataset.reps = String(reps);
    host.dataset.plates = String(plates);
    host.dataset.crushes = String(crushes);
    host.dataset.distortion = body.distortion.toFixed(2);
    host.dataset.height = body.heightFactor.toFixed(2);
    host.dataset.hitstop = performance.now() < hitStopUntil ? '1' : '0';
    host.dataset.barY = String(Math.round(barY));
  };

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, life: number, family = HEAVY, popScale = 1.6, rot = (Math.random() - 0.5) * 0.3, vy = -60) => {
    const t = bigText(text, size, fill, stroke, size * 0.14, family);
    const view = new Container();
    view.addChild(t);
    view.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    view.rotation = rot;
    words.addChild(view);
    floaters.push({ view, born: world, life, vy, pop: popScale });
    return view;
  };
  // Fast taps would stack REP counts on top of each other; each new one replaces the last.
  let lastRep: Container | null = null;

  const setPhase = (p: Phase) => {
    phase = p;
    phaseAt = world;
  };

  // ---- The slam ----
  const land = () => {
    const now = performance.now();
    // The slam's words play alone, not under the last REP and LOCKED OUT.
    for (const f of floaters.splice(0)) f.view.destroy({ children: true });
    setPhase('crushed');
    crushes++;
    barV = 0;
    body.crush(force);
    hitStopUntil = now + HIT_STOP_MS;
    impactFrames = IMPACT_FRAMES;
    impactInvertFirst = !impactInvertFirst;
    shake = 20 + plates * 2;
    impactAt = { x: W / 2, y: headTop() };
    // The floor cracks out from under the Excuse's feet.
    crackPathsNow = crackPaths(W / 2, feetY, 9, Math.min(W * 0.5, H * 0.3), -0.1, Math.PI + 0.1);
    crackAt = world;
    const f = new ShockwaveFilter({ center: { x: W / 2, y: feetY }, amplitude: 36, wavelength: 170, speed: 1200, brightness: 1.2, radius: -1, time: 0 });
    const ring = new Graphics();
    fx.addChild(ring);
    shockwaves.push({ f, start: world, ring, x: W / 2, y: feetY });
    // White sparks off the iron and the Excuse's note torn into paper scraps: no blood.
    for (let i = 0; i < 46; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.8;
      const v = 160 + Math.random() * 520;
      const paper = i % 3 !== 0;
      scraps.push({
        x: W / 2 + (Math.random() - 0.5) * barLen * 0.4,
        y: impactAt.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 16,
        w: paper ? 7 + Math.random() * 9 : 3,
        h: paper ? 5 + Math.random() * 6 : 3,
        t: 0,
        life: paper ? 2.4 : 0.5,
        floor: feetY + 4 + Math.random() * (H - feetY) * 0.5,
        landed: false,
      });
    }
    bubble.visible = false;
    swipe.visible = false;
    pop('ドゴォッ', W / 2, H * 0.24, Math.min(W * 0.17, 66), ORANGE, 0x000000, 1.6, JAPANESE, 1.3, -0.1, 0);
    pop('CRUSHED', W / 2, H * 0.24 + Math.min(W * 0.17, 66) * 0.95, Math.min(W * 0.065, 26), 0xffffff, 0x000000, 1.5, HEAVY, 1.4, 0, 0);
    sound.layer([
      { cue: 'clang', at: 0 },
      { cue: 'boom', at: 0 },
      { cue: 'crunch', at: 10 },
    ]);
  };

  const drop = () => {
    setPhase('drop');
    barV = 0;
    swipeFrom = null;
    swipe.visible = false;
    sound.layer([{ cue: 'whoosh', at: 0 }]);
  };

  // ---- Input: taps lift, a downward swipe from overhead slams ----
  const toLocal = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    if (phase === 'lift') {
      pendingTaps++;
      reps++;
      barKick = -14;
      shake = Math.max(shake, 3);
      prompt.visible = false;
      const p = toLocal(e);
      if (lastRep && !lastRep.destroyed) {
        const i = floaters.findIndex((f) => f.view === lastRep);
        if (i >= 0) floaters.splice(i, 1);
        lastRep.destroy({ children: true });
      }
      lastRep = pop(`REP ${reps}`, p.x, barY - 50, Math.min(W * 0.06, 22), 0xffffff, ORANGE, 0.6, HEAVY, 1.4);
      sound.layer([{ cue: 'clank', at: 0 }]);
    } else if (phase === 'ready') {
      swipeFrom = { id: e.pointerId, y: toLocal(e).y };
      host.setPointerCapture?.(e.pointerId);
    }
  };
  const onMove = (e: PointerEvent) => {
    if (phase === 'ready' && swipeFrom && e.pointerId === swipeFrom.id && toLocal(e).y - swipeFrom.y > SWIPE_PX) drop();
  };
  const onUp = (e: PointerEvent) => {
    onMove(e);
    if (swipeFrom && e.pointerId === swipeFrom.id) swipeFrom = null;
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  // ---- Frame ----
  let last = performance.now();
  let raf = 0;
  const diag = Math.hypot(W, H);

  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const dt = now < hitStopUntil ? 0 : realDt;
    world += dt;
    const filters: Filter[] = [];

    if (phase === 'lift') {
      lift = stepLift(lift, dt, pendingTaps, plates);
      pendingTaps = 0;
      barY = lerp(restY, topY, easeOut(lift));
      if (lift >= 1) {
        setPhase('ready');
        barY = topY;
        swipe.visible = true;
        // Overhead, LOCKED OUT and SWIPE DOWN take the Excuse's place.
        bubble.visible = false;
        pop('LOCKED OUT', W / 2, H * 0.36, Math.min(W * 0.07, 28), GOLD, 0x000000, 1, HEAVY, 1.5, -0.06, -20);
        sound.layer([{ cue: 'fanfare', at: 0 }]);
      }
    } else if (phase === 'ready') {
      // Overhead, the bar trembles under the weight.
      barY = topY + Math.sin(world * 40) * 1.5;
      swipe.scale.set(1 + 0.06 * Math.sin(world * 8));
    } else if (phase === 'drop') {
      barV += 5200 * (H / 700) * dt;
      barY += barV * dt;
      if (barY >= headTop()) {
        barY = headTop();
        land();
      }
    } else if (phase === 'crushed') {
      barY = headTop() - 6;
      if (world - phaseAt >= CRUSHED_MS / 1000) setPhase('rise');
    } else if (phase === 'rise') {
      // The Excuse peels itself up off the floor and the bar goes back to your hands.
      const p = clamp((world - phaseAt) / (RISE_MS / 1000));
      if (p < 1) body.crush(lerp(force, 0.4, easeOut(p)));
      barAlpha = 1 - p;
      barY = headTop() - 6;
      if (p >= 1) {
        body.release();
        lift = 0;
        barY = restY;
        barAlpha = 1;
        bubble.visible = true;
        say('That didn’t count.');
        nextTauntAt = world + TAUNT_EVERY_S;
        pop('AGAIN', W / 2, H * 0.3, Math.min(W * 0.07, 28), 0xffffff, 0x000000, 1, HEAVY, 1.4, 0, -20);
        setPhase('lift');
      }
    }

    // The Excuse's lines while you lift.
    if (phase === 'lift' && world >= nextTauntAt) {
      say(fighter.taunts[++tauntIndex % fighter.taunts.length]!);
      bubble.visible = true;
      nextTauntAt = world + TAUNT_EVERY_S;
    }

    // Bar and arms.
    barKick += (0 - barKick) * Math.min(1, realDt * 10);
    const landedBend = phase === 'crushed' ? 16 * Math.exp(-(world - phaseAt) * 6) * Math.cos((world - phaseAt) * 40) + 6 : 0;
    bar.clear();
    drawBarbell(bar, barLen, plates, barKick * 0.5 + landedBend + (phase === 'ready' ? 4 : 0));
    bar.position.set(W / 2, barY);
    bar.alpha = barAlpha;
    arms.clear();
    if (phase === 'lift' || phase === 'ready') {
      for (const side of [-1, 1]) {
        const hx = W / 2 + side * barLen * 0.22;
        arms.moveTo(W / 2 + side * W * 0.36, H + 30).lineTo(hx, barY + 6).stroke({ width: 26, color: 0x8a5a3a, cap: 'round' });
        arms.moveTo(W / 2 + side * W * 0.36, H + 30).lineTo(hx, barY + 6).stroke({ width: 20, color: SKIN, cap: 'round' });
        arms.circle(hx, barY, 13).fill(0xc99870).stroke({ width: 3, color: 0x000000 });
      }
    }

    body.update(dt, now, phase === 'lift' || phase === 'ready' ? 0.015 * Math.sin(world * 2.4) : 0);
    shadow.scale.x = 1 / Math.max(0.4, body.heightFactor) ** 0.5;

    // Floor cracks spread from the slam and fade as the Excuse gets up.
    cracks.clear();
    if (crackPathsNow.length) {
      const age = world - crackAt;
      const grow = easeOut(clamp(age / 0.2));
      const fade = phase === 'rise' || phase === 'lift' || phase === 'ready' ? clamp(1 - (age - CRUSHED_MS / 1000) / 1.2) : 1;
      if (fade <= 0) crackPathsNow = [];
      else {
        strokePaths(cracks, crackPathsNow, grow, 7, ORANGE, 0.4 * fade);
        strokePaths(cracks, crackPathsNow, grow, 2.5, 0x000000, fade);
        strokePaths(cracks, crackPathsNow, grow, 1, 0xffd2bd, 0.8 * fade);
      }
    }

    // Sparks and paper scraps: they fly, flutter down and settle on the floor.
    for (let i = scraps.length - 1; i >= 0; i--) {
      const s = scraps[i]!;
      s.t += dt;
      if (s.t >= s.life) {
        scraps.splice(i, 1);
        continue;
      }
      if (!s.landed) {
        const paper = s.w > 3;
        s.vy += (paper ? 700 : 1200) * dt;
        if (paper) {
          s.vx *= 1 - Math.min(1, dt * 2.5);
          s.vy = Math.min(s.vy, 220);
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        if (paper && s.vy > 0 && s.y >= s.floor) s.landed = true;
      }
    }
    drawScraps(scrapsG, scraps);

    // Floating words.
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      const p = (world - f.born) / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y += f.vy * dt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i]!;
      const secs = world - s.start;
      const p = secs / 0.7;
      if (p >= 1) {
        s.ring.destroy();
        shockwaves.splice(i, 1);
        continue;
      }
      s.f.time = secs;
      filters.push(s.f);
      const r = s.f.speed * secs;
      s.ring.clear().ellipse(s.x, s.y, r, r * 0.3).stroke({ width: lerp(20, 2, p), color: 0xffffff, alpha: 1 - p });
    }

    // Impact frame: three rendered frames of pure black and white, rays from the slam.
    impact.clear();
    if (impactFrames > 0) {
      const k = IMPACT_FRAMES - impactFrames;
      const invert = (k % 2 === 0) === impactInvertFirst;
      ink.matrix = inkMatrix(invert);
      filters.push(ink);
      const { x: cx, y: cy } = impactAt;
      for (let j = 0; j < 26; j++) {
        const a = (j / 26) * Math.PI * 2 + k * 0.4;
        impact.poly([cx, cy, cx + Math.cos(a - 0.045) * diag, cy + Math.sin(a - 0.045) * diag, cx + Math.cos(a + 0.045) * diag, cy + Math.sin(a + 0.045) * diag]).fill(0xffffff);
      }
      host.dataset.impact = invert ? 'white' : 'black';
      host.dataset.impactFrames = String(Number(host.dataset.impactFrames ?? 0) + 1);
      impactFrames--;
    } else {
      host.dataset.impact = '';
    }

    // Lift meter.
    meter.clear().roundRect(meterX - 6, meterTop, 12, meterH, 6).fill({ color: 0x000000, alpha: 0.5 });
    const shown = phase === 'lift' ? lift : phase === 'ready' || phase === 'drop' ? 1 : 0;
    if (shown > 0) meter.roundRect(meterX - 6, meterTop + meterH * (1 - shown), 12, Math.max(12, meterH * shown), 6).fill(shown >= 1 ? GOLD : ORANGE);

    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 90);
    stage.position.set(sx, sy);
    scene.filters = filters;
    app.render();
    report();
    if (!stopped) raf = requestAnimationFrame(frame);
  };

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
      body.destroy();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}


function drawScraps(g: Graphics, scraps: readonly Scrap[]) {
  g.clear();
  for (const s of scraps) {
    const alpha = Math.min(1, (1 - s.t / s.life) * 3);
    const c = Math.cos(s.rot);
    const n = Math.sin(s.rot);
    const hw = s.w / 2;
    const hh = s.h / 2;
    g.poly([s.x - hw * c + hh * n, s.y - hw * n - hh * c, s.x + hw * c + hh * n, s.y + hw * n - hh * c, s.x + hw * c - hh * n, s.y + hw * n + hh * c, s.x - hw * c - hh * n, s.y - hw * n + hh * c]).fill({
      color: s.w > 3 ? PAPER_SCRAP : 0xffffff,
      alpha,
    });
  }
}
