import { ColorMatrixFilter, Container, Graphics, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { bigText, clamp, easeOut, easeOutBack, getPixi, HEAVY, inkMatrix, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { drawKicker, drawRunner, drawWraith, WALK_YELLOW } from './drawings.ts';
import { atTop, kickMeter, newRun, paceOf, reachOf, sideOf, stepRun, tapRun, type Run, type Side } from './rules.ts';

/**
 * Couch Escape: run down a night street from the Couch Wraith by tapping the
 * left and right halves of the screen in turn. Slow down and its cushion
 * hands close in; if they reach you it drags you back and you start again.
 * Hold top speed for about 5 seconds and you leap into a flying kick that
 * bursts it into white stuffing; it sews itself back together a few seconds
 * later. There is no score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the other activities,
 * so a test that controls the page clock can step it frame by frame. World
 * time stops during hit-stop; shake, words and the impact frame run on real
 * time.
 */

export interface CouchOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface CouchGame {
  stop(): void;
}

/** Seconds the flying kick takes from the runner's spot to the Wraith. */
const KICK_FLY_S = 0.45;
/** The kick's hit holds still this long: the hit-stop. */
const BURST_STOP_S = 0.12;
/** Seconds from the burst until a new Wraith has sewn itself together. */
const RESPAWN_S = 3;
/** Seconds the caught runner is held before the run starts over. */
const CAUGHT_S = 1.6;
/** Street pixels per second at full speed, per unit of the phone's size. */
const RUN_PX = 900;
const MAX_DT = 0.05;

interface Bit {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  spin: number;
  age: number;
  life: number;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

type Phase = 'ready' | 'running' | 'caught' | 'kick' | 'burst';

export async function startCouch(o: CouchOptions): Promise<CouchGame> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const u = Math.min(W / 393, H / 852);

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout: a side-on street, the runner right of centre heading right, the Wraith behind at the left. ----
  const groundY = H * 0.68;
  const runnerX = W * 0.64;
  const runnerScale = 1.1 * u;
  const wraithScale = 0.62 * u;

  const scene = new Container();
  const sky = verticalGradient(W, groundY, [
    [0, '#05061a'],
    [0.7, '#1b1740'],
    [1, '#3a2a55'],
  ]);
  const stars = new Graphics();
  for (let i = 0; i < 40; i++) stars.circle(Math.random() * W, Math.random() * groundY * 0.55, Math.random() * 1.4 + 0.4).fill({ color: 0xffffff, alpha: 0.4 + Math.random() * 0.5 });
  stars.circle(W * 0.82, H * 0.14, 26 * u).fill({ color: 0xfff4c8, alpha: 0.9 });
  const skyline = new Graphics();
  const street = new Graphics();
  const lines = new Graphics();
  const back = new Container();
  back.addChild(sky, stars, skyline, street, lines);
  const impact = new Graphics();
  const wraith = new Graphics();
  const runner = new Graphics();
  const fx = new Container();
  scene.addChild(back, impact, wraith, runner, fx);
  const words = new Container();
  const hud = new Graphics();
  const hint = bigText('TAP LEFT · RIGHT', Math.min(W * 0.06, 24), 0xffffff, 0x000000, 5);
  hint.position.set(W / 2, H * 0.78);
  const kickLabel = bigText('KICK', Math.min(W * 0.04, 15), 0xffffff, 0x000000, 3);
  const padL = bigText('L', 26 * u, 0xffffff, 0x000000, 4);
  const padR = bigText('R', 26 * u, 0xffffff, 0x000000, 4);
  stage.addChild(scene, words, hud, hint, kickLabel, padL, padR);

  // Two buildings rows, drawn once over a wide strip and scrolled.
  const skylineW = W * 2;
  const buildings = Array.from({ length: 18 }, (_, i) => ({ x: (i / 18) * skylineW, w: (40 + Math.random() * 60) * u, h: (80 + Math.random() * 170) * u }));

  // ---- State ----
  let phase: Phase = 'ready';
  let run: Run = newRun();
  let world = 0;
  let scroll = 0;
  let stride = 0;
  let strideShown = 0;
  let phaseT = 0;
  let kicks = 0;
  let catches = 0;
  let strides = 0;
  let stumbles = 0;
  let shake = 0;
  let hitStopUntil = 0;
  let impactFrames = 0;
  let impactInvert = false;
  let impactAt = { x: W / 2, y: H / 2 };
  let wraithAlpha = 1;
  let kickFrom = { x: runnerX, y: groundY };
  let stopped = false;
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number }[] = [];
  const ink = new ColorMatrixFilter();

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  /**
   * Where the Wraith's seat floats: further left the bigger the gap. During
   * the kick it lunges back on screen to meet you, so the burst lands where
   * it can be seen whole.
   */
  const wraithPos = () => {
    const x = lerp(W * 0.26, -W * 0.12, run.gap);
    const lunge = phase === 'kick' ? easeOut(clamp(phaseT / KICK_FLY_S)) : phase === 'burst' ? 1 : 0;
    return { x: lerp(x, W * 0.24, lunge), y: groundY - 110 * wraithScale + Math.sin(world * 2.4) * 8 * u };
  };

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.2;
    view.label = text === 'STUMBLE' ? 'stumble' : '';
    words.addChild(view);
    // Capped so the pop-in's first, larger frame, which hit-stop holds, stays inside the screen.
    const pop = Math.min(opts.pop ?? 1.8, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -20, pop });
  };

  const spawn = (x: number, y: number, n: number, k: { v0: number; v1: number; gravity: number; drag: number; life: number; draw: (g: Graphics, i: number) => void }) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = lerp(k.v0, k.v1, Math.random()) * u;
      const g = new Graphics();
      k.draw(g, i);
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * u, gravity: k.gravity * u, drag: k.drag, spin: (Math.random() - 0.5) * 8, age: 0, life: k.life * (0.7 + Math.random() * 0.6) });
    }
  };

  /** A tuft of stuffing: a few overlapping white puffs. */
  const tuft = (g: Graphics) => {
    const r = (5 + Math.random() * 7) * u;
    for (let j = 0; j < 4; j++) g.circle((Math.random() - 0.5) * r * 1.6, (Math.random() - 0.5) * r * 1.2, r * (0.6 + Math.random() * 0.5)).fill(j % 2 ? 0xffffff : 0xf1eef6);
  };

  const clearWords = () => {
    for (const f of floaters) f.view.destroy({ children: true });
    floaters.length = 0;
  };

  const burst = (now: number) => {
    // The kick's words give way to the hit's.
    clearWords();
    phase = 'burst';
    phaseT = 0;
    kicks++;
    hitStopUntil = now + BURST_STOP_S * 1000;
    const c = wraithPos();
    impactAt = { x: c.x, y: c.y - 40 * wraithScale };
    impactFrames = 3;
    impactInvert = !impactInvert;
    shockwaves.push({ f: new ShockwaveFilter({ center: impactAt, amplitude: 40, wavelength: 180, speed: 1300, brightness: 1.2, radius: -1, time: 0 }), start: world, ms: 0.8 });
    shake = Math.max(shake, 18 * u);
    // Clean, as chosen for every activity: white stuffing, cushion scraps and white sparks, never blood.
    spawn(impactAt.x, impactAt.y, 60, { v0: 120, v1: 520, gravity: 160, drag: 1.6, life: 2.6, draw: tuft });
    spawn(impactAt.x, impactAt.y, 16, {
      v0: 200,
      v1: 600,
      gravity: 700,
      drag: 0.4,
      life: 1.8,
      draw: (g, i) => g.roundRect(-8 * u, -6 * u, 16 * u, 12 * u, 3 * u).fill(i % 2 ? 0x9c86bd : 0x6e5a8c).stroke({ width: 2, color: 0x111018 }),
    });
    spawn(impactAt.x, impactAt.y, 26, { v0: 400, v1: 900, gravity: 0, drag: 2, life: 0.4, draw: (g) => g.poly([0, -9 * u, 2 * u, 0, 0, 9 * u, -2 * u, 0]).fill(0xffffff) });
    floatText('ドカッ', Math.min(W * 0.2, 80), 0xffffff, 0x2a1840, W * 0.42, H * 0.28, 1.5, { jp: true, vy: -8, pop: 1.9, rot: -0.12 });
    floatText('ESCAPED', Math.min(W * 0.075, 30), WALK_YELLOW, 0x000000, W * 0.5, H * 0.38, 1.8, { vy: -8, pop: 1.4, rot: 0 });
    sound.layer([
      { cue: 'smash', at: 0 },
      { cue: 'stuffing', at: 40 },
      { cue: 'shockwave', at: 0 },
    ]);
  };

  // ---- Input: each finger down is a footfall on its side of the screen ----
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    if (phase === 'ready') phase = 'running';
    if (phase !== 'running') return;
    const r = host.getBoundingClientRect();
    const side: Side = sideOf(e.clientX - r.left, r.width);
    const t = tapRun(run, side);
    run = t.run;
    if (t.stride) {
      strides++;
      stride += Math.PI;
      play('step');
    } else {
      stumbles++;
      play('whiff');
      // One STUMBLE at a time: a run of them restarts it rather than stacking.
      const old = floaters.findIndex((f) => f.view.label === 'stumble');
      if (old >= 0) floaters.splice(old, 1)[0]!.view.destroy({ children: true });
      floatText('STUMBLE', Math.min(W * 0.045, 18), 0xffb4b4, 0x000000, runnerX, groundY - 150 * runnerScale, 0.7, { vy: -30, pop: 1.2, rot: 0 });
    }
  };
  host.addEventListener('pointerdown', onDown);

  let last = performance.now();
  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(MAX_DT, (now - last) / 1000);
    last = now;
    const dt = now < hitStopUntil ? 0 : realDt;
    world += dt;
    phaseT += dt;
    const filters: Filter[] = [];

    if (phase === 'running' && dt > 0) {
      const step = stepRun(run, dt);
      run = step.run;
      if (step.outcome === 'kick') {
        phase = 'kick';
        phaseT = 0;
        kickFrom = { x: runnerX, y: groundY };
        play('kick');
        floatText('FLYING KICK', Math.min(W * 0.06, 24), WALK_YELLOW, 0x000000, W / 2, H * 0.2, 1, { vy: -10, pop: 1.5, rot: 0 });
      } else if (step.outcome === 'caught') {
        phase = 'caught';
        phaseT = 0;
        catches++;
        shake = Math.max(shake, 8 * u);
        play('thunk');
        floatText('GRABBED', Math.min(W * 0.075, 30), 0xd8c8ff, 0x000000, W / 2, H * 0.24, 1.4, { vy: -10, pop: 1.5, rot: 0 });
        floatText('Sit down. Just one more episode.', Math.min(W * 0.04, 15), 0xffffff, 0x000000, W / 2, H * 0.3, 1.4, { vy: -10, pop: 1.1, rot: 0 });
      }
    } else if (phase === 'caught' && phaseT >= CAUGHT_S) {
      phase = 'ready';
      run = newRun();
    } else if (phase === 'kick' && phaseT >= KICK_FLY_S) {
      burst(now);
    } else if (phase === 'burst') {
      wraithAlpha = 0;
      if (phaseT >= RESPAWN_S) {
        phase = 'ready';
        run = newRun();
        floatText('IT SEWED ITSELF BACK', Math.min(W * 0.05, 20), 0xd8c8ff, 0x000000, W / 2, H * 0.22, 1.4, { vy: -10, pop: 1.3, rot: 0 });
      }
    }
    if (phase === 'ready') wraithAlpha = Math.min(1, wraithAlpha + realDt * 2);
    else if (phase !== 'burst') wraithAlpha = 1;

    // The street scrolls with speed; still while caught or waiting.
    const moving = phase === 'running' || phase === 'kick';
    scroll += (moving ? run.speed : 0) * RUN_PX * u * dt;
    skyline.clear();
    for (const b of buildings) {
      const x = ((((b.x - scroll * 0.25) % skylineW) + skylineW) % skylineW) - W * 0.3;
      skyline.rect(x, groundY - b.h, b.w, b.h).fill(0x141230);
      // Lit windows by row and column, so the same ones stay lit as the building scrolls.
      for (let row = 0, wy = groundY - b.h + 12 * u; wy < groundY - 14 * u; row++, wy += 22 * u) {
        for (let col = 0, wx = x + 8 * u; wx < x + b.w - 10 * u; col++, wx += 16 * u) if ((row * 3 + col * 5 + b.w) % 4 < 1.3) skyline.rect(wx, wy, 6 * u, 9 * u).fill({ color: 0xffd36a, alpha: 0.6 });
      }
    }
    street.clear();
    street.rect(0, groundY, W, H - groundY).fill(0x24222e);
    street.rect(0, groundY, W, 6 * u).fill(0x55526a);
    const dash = 90 * u;
    for (let x = -((scroll * 1) % dash); x < W; x += dash) street.rect(x, groundY + 70 * u, dash * 0.5, 6 * u).fill(0x77748c);
    // Streetlights with pools of light, passing at the street's speed.
    const lampGap = 260 * u;
    for (let x = -((scroll * 1) % lampGap) + lampGap * 0.6; x < W + lampGap; x += lampGap) {
      street.poly([x, groundY - 160 * u, x - 50 * u, groundY + 30 * u, x + 50 * u, groundY + 30 * u]).fill({ color: 0xfff0b0, alpha: 0.07 });
      street.rect(x - 2 * u, groundY - 170 * u, 4 * u, 170 * u).fill(0x3c3a50);
      street.circle(x, groundY - 172 * u, 7 * u).fill(0xfff0b0);
    }
    // Speed lines across the street once you are fast.
    lines.clear();
    if (moving && run.speed > 0.6) {
      const a = (run.speed - 0.6) / 0.4;
      for (let i = 0; i < 14; i++) {
        const y = H * 0.12 + ((i * 97) % 100) * 0.0058 * H;
        const len = (80 + ((i * 53) % 120)) * u;
        const x = W - ((scroll * 2.2 + i * 211) % (W + len));
        lines.moveTo(x, y).lineTo(x + len, y).stroke({ width: 2, color: 0xffffff, alpha: 0.45 * a });
      }
    }

    // The Wraith, reaching harder the closer it gets.
    const wp = wraithPos();
    wraith.clear();
    wraith.visible = phase !== 'burst';
    wraith.alpha = wraithAlpha;
    if (wraith.visible) {
      const reach = phase === 'caught' ? 1 : phase === 'ready' ? 0 : reachOf(run.gap);
      const armLength = Math.max(0, (runnerX - 30 * u - wp.x) / wraithScale - 170);
      drawWraith(wraith, reach, armLength, world * 3, phase === 'caught');
      wraith.scale.set(wraithScale);
      wraith.position.set(wp.x, wp.y);
    }

    // The runner: a stride per tap, leaning into speed; flying at the Wraith during the kick.
    runner.clear();
    const hitAt = { x: wp.x + 120 * wraithScale, y: wp.y - 40 * wraithScale };
    if (phase === 'kick' || (phase === 'burst' && phaseT < 0.35)) {
      const p = phase === 'kick' ? easeOut(clamp(phaseT / KICK_FLY_S)) : 1;
      const x = lerp(kickFrom.x, hitAt.x, p);
      const y = lerp(kickFrom.y - 70 * runnerScale, hitAt.y, p) - Math.sin(p * Math.PI) * 90 * u;
      drawKicker(runner);
      runner.scale.set(runnerScale);
      runner.position.set(x, y);
      runner.rotation = -0.2 * p;
    } else if (phase === 'burst' && phaseT < 1) {
      // After the hit the runner springs off the burst and lands back in its spot on the street.
      const p = easeOut((phaseT - 0.35) / 0.65);
      drawRunner(runner, strideShown, 0);
      runner.scale.set(runnerScale);
      runner.rotation = 0;
      runner.position.set(lerp(hitAt.x, runnerX, p), lerp(hitAt.y + 70 * runnerScale, groundY, p) - Math.sin(p * Math.PI) * 60 * u);
    } else {
      strideShown += (stride - strideShown) * Math.min(1, realDt * 14);
      const bob = Math.abs(Math.sin(strideShown)) * 6 * u * run.speed;
      const back = phase === 'caught' ? -easeOut(clamp(phaseT / 0.5)) * 40 * u : 0;
      drawRunner(runner, strideShown, phase === 'running' ? run.speed : 0);
      runner.scale.set(runnerScale);
      runner.rotation = 0;
      runner.position.set(runnerX + back, groundY - bob);
    }

    // Stuffing, scraps and sparks: stuffing drifts down slowly as it would.
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        b.g.destroy();
        bits.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vy = b.vy * slow + b.gravity * dt;
      b.x += b.vx * dt;
      b.y = Math.min(groundY + 20 * u, b.y + b.vy * dt);
      b.g.position.set(b.x, b.y);
      b.g.rotation += b.spin * dt;
      b.g.alpha = clamp(1 - (b.age / b.life - 0.75) / 0.25);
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

    // Impact frame: a few rendered frames of pure black and white, impact lines from the kick.
    impact.clear();
    if (impactFrames > 0) {
      const invert = impactFrames % 2 === 0 ? impactInvert : !impactInvert;
      ink.matrix = inkMatrix(invert);
      filters.push(ink);
      const diag = Math.hypot(W, H);
      for (let j = 0; j < 24; j++) {
        const a = (j / 24) * Math.PI * 2 + impactFrames * 0.4;
        impact.poly([impactAt.x, impactAt.y, impactAt.x + Math.cos(a - 0.05) * diag, impactAt.y + Math.sin(a - 0.05) * diag, impactAt.x + Math.cos(a + 0.05) * diag, impactAt.y + Math.sin(a + 0.05) * diag]).fill(0xffffff);
      }
      host.dataset.impact = invert ? 'white' : 'black';
      host.dataset.impactFrames = String(Number(host.dataset.impactFrames ?? 0) + 1);
      impactFrames--;
    } else {
      host.dataset.impact = '';
    }

    // HUD: the kick meter over the street, and the two thumb pads, the next one lit.
    hud.clear();
    const meterW = W * 0.56;
    const meterX = (W - meterW) / 2;
    const meterY = H * 0.86;
    const k = phase === 'kick' || phase === 'burst' ? 1 : kickMeter(run);
    hud.roundRect(meterX - 3, meterY - 3, meterW + 6, 18, 9).fill({ color: 0x000000, alpha: 0.6 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
    if (k > 0) hud.roundRect(meterX, meterY, meterW * k, 12, 6).fill(atTop(run) || k >= 1 ? WALK_YELLOW : 0xb8a640);
    kickLabel.position.set(W / 2, meterY - 14);
    const next: Side | null = phase === 'running' || phase === 'ready' ? (run.lastSide === 'left' ? 'right' : run.lastSide === 'right' ? 'left' : null) : null;
    const padY = H * 0.93;
    for (const [side, x, label] of [
      ['left', W * 0.2, padL],
      ['right', W * 0.8, padR],
    ] as const) {
      const lit = next === null || next === side;
      hud.circle(x, padY, 30 * u).fill({ color: lit ? WALK_YELLOW : 0xffffff, alpha: lit ? 0.35 : 0.1 }).stroke({ width: 2, color: 0xffffff, alpha: lit ? 0.8 : 0.3 });
      label.position.set(x, padY);
      label.alpha = lit ? 1 : 0.4;
    }
    hint.visible = phase === 'ready';
    hint.alpha = 0.6 + 0.4 * Math.sin(world * 4 + realDt);

    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 50);
    stage.position.set(sx, sy);
    scene.filters = filters;
    app.render();

    host.dataset.state = phase;
    host.dataset.speed = run.speed.toFixed(2);
    host.dataset.gap = run.gap.toFixed(2);
    host.dataset.pace = String(paceOf(run));
    host.dataset.top = atTop(run) ? '1' : '0';
    host.dataset.kick = k.toFixed(2);
    host.dataset.reach = reachOf(run.gap).toFixed(2);
    host.dataset.strides = String(strides);
    host.dataset.stumbles = String(stumbles);
    host.dataset.kicks = String(kicks);
    host.dataset.catches = String(catches);
    host.dataset.stuffing = String(bits.length);
    host.dataset.hitstop = now < hitStopUntil ? '1' : '0';
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.kicks = '0';

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('pointerdown', onDown);
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
