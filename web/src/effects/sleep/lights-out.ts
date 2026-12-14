import { ColorMatrixFilter, Container, Graphics, Text } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeOut, easeOutBack, getPixi, inkMatrix, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { crescent } from './moon.ts';
import { afterSlam, BUBBLE_FLIGHT_S, BUBBLE_GAP_S, BUBBLE_R, bubblesInWave, releaseOf, RESET_S, SLAMS_TO_BURST, swipes, windUp } from './rules.ts';

/**
 * Lights Out: the Doomscroller, a phantom whose face is a glowing phone,
 * hovers over a sleeper and throws notification bubbles at them. Swipe the
 * bubbles away. Once a wave is gone, hold anywhere to wind up a pillow and let
 * go to slam it; three slams burst the Doomscroller into white feathers, and
 * a new one drifts in to play again. No score and no timer, and no blood.
 *
 * Time comes from requestAnimationFrame's clock, as in the other activities,
 * so a test that controls the page clock can step it frame by frame. World
 * time stops during hit-stop; shake and the impact frame run on real time.
 * Sizes are the plan's 360 x 700 phone units times u.
 */

export interface LightsOutOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** The screen's title and close button end here, in pixels; the slam pips go below them. */
  hudTop: number;
  sound: Sound;
}

export interface LightsOutGame {
  stop(): void;
}

type State = 'wave' | 'open' | 'windup' | 'slamming' | 'burst' | 'rising';

const NIGHT_TOP = 0x0a0d24;
const NIGHT_BOTTOM = 0x171c3c;
const SCREEN_GLOW = 0x56c8ff;
const CLOAK = 0x1c1433;
const MAX_DT = 0.05;
/** The pillow's flight from the finger to the Doomscroller. */
const SLAM_FLIGHT_S = 0.16;
const SLAM_STOP_S = 0.1;
const SLAM_IMPACT_S = 0.1;
const BURST_STOP_S = 0.14;
const BURST_IMPACT_S = 0.16;
/** From a slam that does not burst it until the next wave starts. */
const NEXT_WAVE_S = 0.8;
const RISE_S = 0.8;
const MESSAGES = ['3 new likes', 'You won’t believe…', 'Breaking news', 'Just one more', '12 unread', 'Someone posted', 'Trending now', 'Watch next'];
const APP_COLOURS = [0xff4d6d, 0x4dabff, 0xffc94d, 0x8f6bff, 0x4dffb0];

interface Bubble {
  view: Container;
  from: { x: number; y: number };
  t: number;
  /** Seconds before it leaves the Doomscroller. */
  delay: number;
  /** Which way its arc swings on the way down: 1 right, -1 left. */
  side: number;
  x: number;
  y: number;
  /** Set once swiped: it flies off this way and fades. */
  away: { vx: number; vy: number; t: number } | null;
}

interface Bit {
  view: Graphics | Text;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  drag: number;
  sway: number;
  t: number;
  life: number;
}

/** The Doomscroller in phone units, centred on its phone face: a hood, a cloak trailing into wisps, and reaching arms. */
function drawDoomscroller(g: Graphics) {
  for (let i = 4; i >= 1; i--) g.circle(0, -6, 40 + i * 12).fill({ color: SCREEN_GLOW, alpha: 0.05 });
  // The cloak fades out downward in steps, the same outline drawn smaller and fainter.
  for (let i = 0; i < 5; i++) {
    const k = i / 5;
    g.moveTo(-58, 0)
      .quadraticCurveTo(-60, lerp(140, 70, k), -30, lerp(170, 80, k))
      .quadraticCurveTo(-14, lerp(130, 70, k), 0, lerp(165, 80, k))
      .quadraticCurveTo(14, lerp(130, 70, k), 30, lerp(170, 80, k))
      .quadraticCurveTo(60, lerp(140, 70, k), 58, 0)
      .fill({ color: CLOAK, alpha: 0.3 });
  }
  g.moveTo(-60, 30).quadraticCurveTo(-64, -60, 0, -78).quadraticCurveTo(64, -60, 60, 30).quadraticCurveTo(0, 50, -60, 30).fill(CLOAK);
  g.moveTo(-50, 10).quadraticCurveTo(-90, 30, -104, 70).stroke({ width: 12, color: CLOAK, cap: 'round' });
  g.moveTo(50, 10).quadraticCurveTo(90, 30, 104, 70).stroke({ width: 12, color: CLOAK, cap: 'round' });
  // The face is a phone: a black case, a glowing screen, angry eyes and a badge that never clears.
  g.roundRect(-27, -54, 54, 92, 9).fill(0x07070c);
  g.roundRect(-22, -46, 44, 76, 5).fill(SCREEN_GLOW);
  g.roundRect(-22, -46, 44, 30, 5).fill({ color: 0xffffff, alpha: 0.25 });
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) g.roundRect(-17 + c * 13, 4 + r * 11, 8, 8, 2).fill({ color: 0x0b2b5a, alpha: 0.45 });
  g.poly([-16, -26, -4, -20, -16, -14]).fill(0x0b1030);
  g.poly([16, -26, 4, -20, 16, -14]).fill(0x0b1030);
  g.roundRect(-8, -8, 16, 3, 1.5).fill(0x0b1030);
  g.circle(24, -52, 9).fill(0xff3b4f);
  g.roundRect(-6, -52, 12, 3, 1.5).fill(0x1a1a22);
}

/** A notification bubble in phone units: a glowing pill with an app icon and one line. */
function makeBubble(i: number, u: number): Container {
  const c = new Container();
  const g = new Graphics();
  g.roundRect(-64, -22, 128, 44, 16).stroke({ width: 8, color: SCREEN_GLOW, alpha: 0.35 });
  g.roundRect(-64, -22, 128, 44, 16).fill({ color: 0xf4f7ff, alpha: 0.95 });
  g.roundRect(-56, -14, 28, 28, 8).fill(APP_COLOURS[i % APP_COLOURS.length]!);
  g.circle(-30, -14, 6).fill(0xff3b4f);
  const t = new Text({ text: MESSAGES[i % MESSAGES.length]!, style: { fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: 13, fontWeight: '700', fill: 0x16182a } });
  t.anchor.set(0, 0.5);
  t.position.set(-22, 0);
  t.scale.set(Math.min(1, 80 / Math.max(1, t.width)));
  c.addChild(g, t);
  c.scale.set(u);
  return c;
}

/** The pillow in phone units, centred: a plump rectangle with tufted corners and a seam. */
function drawPillow(g: Graphics) {
  g.roundRect(-50, -32, 100, 64, 26).fill(0xf3f5ff).stroke({ width: 3, color: 0xb8c0e0 });
  for (const [x, y] of [
    [-50, -32],
    [50, -32],
    [-50, 32],
    [50, 32],
  ] as const)
    g.circle(x * 0.92, y * 0.86, 6).fill(0xf3f5ff);
  g.moveTo(-34, 0).quadraticCurveTo(0, 6, 34, 0).stroke({ width: 2, color: 0xc8cde8 });
}

/** A feather in phone units: a white vane and its spine. */
function drawFeather(g: Graphics, len: number) {
  g.ellipse(0, 0, len * 0.28, len).fill(0xffffff);
  g.moveTo(0, -len * 1.1).lineTo(0, len * 1.05).stroke({ width: 1, color: 0xc8cde0 });
}

export async function startLightsOut(o: LightsOutOptions): Promise<LightsOutGame> {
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

  // The impact frame inks the scene; the HUD and words stay readable on top.
  const scene = new Container();
  const words = new Container();
  const hud = new Container();
  stage.addChild(scene, words, hud);

  // ---- A dark bedroom: a window with the moon, the sleeper in bed. ----
  const back = new Graphics();
  const edge = 24;
  const bands = 24;
  for (let i = 0; i < bands; i++) {
    const p = i / (bands - 1);
    const lerpC = (a: number, b: number, s: number) => Math.round(lerp((a >> s) & 0xff, (b >> s) & 0xff, p)) << s;
    back.rect(-edge, (i * H) / bands - (i === 0 ? edge : 0), W + edge * 2, H / bands + 1 + (i === 0 || i === bands - 1 ? edge : 0)).fill(lerpC(NIGHT_TOP, NIGHT_BOTTOM, 16) | lerpC(NIGHT_TOP, NIGHT_BOTTOM, 8) | lerpC(NIGHT_TOP, NIGHT_BOTTOM, 0));
  }
  const winX = W - 96 * u;
  const winY = H * 0.5;
  back.roundRect(winX - 50 * u, winY - 60 * u, 100 * u, 120 * u, 6 * u).fill(0x1d2a5e).stroke({ width: 6 * u, color: 0x2a2440 });
  back.moveTo(winX, winY - 60 * u).lineTo(winX, winY + 60 * u).moveTo(winX - 50 * u, winY).lineTo(winX + 50 * u, winY).stroke({ width: 4 * u, color: 0x2a2440 });
  const winMoon = new Graphics();
  crescent(winMoon, 14 * u, 0xfff4c8);
  winMoon.position.set(winX - 22 * u, winY - 32 * u);
  winMoon.rotation = -0.4;

  const bedY = H * 0.8;
  const headX = W * 0.32;
  const headY = bedY - 18 * u;
  const bed = new Graphics();
  bed.roundRect(W * 0.08, bedY - 70 * u, 24 * u, 150 * u, 6 * u).fill(0x3a2a4a);
  bed.roundRect(W * 0.1, bedY, W * 0.86, 60 * u, 10 * u).fill(0x2a2140);
  bed.roundRect(headX - 52 * u, headY - 6 * u, 104 * u, 40 * u, 18 * u).fill(0xdfe4ff);
  const head = new Graphics();
  const blanket = new Graphics()
    .moveTo(headX + 20 * u, bedY + 10 * u)
    .quadraticCurveTo(headX + 40 * u, bedY - 40 * u, headX + 120 * u, bedY - 34 * u)
    .quadraticCurveTo(W * 0.9, bedY - 30 * u, W * 0.95, bedY + 10 * u)
    .lineTo(W * 0.95, bedY + 40 * u)
    .lineTo(headX + 10 * u, bedY + 40 * u)
    .closePath()
    .fill(0x3d4f9a);
  const drawHead = (awake: boolean) => {
    head.clear();
    head.circle(headX, headY, 24 * u).fill(0xf2c9a0);
    head.moveTo(headX - 24 * u, headY - 4 * u).quadraticCurveTo(headX - 20 * u, headY - 30 * u, headX + 6 * u, headY - 26 * u).quadraticCurveTo(headX + 26 * u, headY - 22 * u, headX + 24 * u, headY - 6 * u).quadraticCurveTo(headX, headY - 16 * u, headX - 24 * u, headY - 4 * u).fill(0x3a2a20);
    if (awake) {
      head.circle(headX - 8 * u, headY + 2 * u, 3.4 * u).fill(0x1a1020);
      head.circle(headX + 8 * u, headY + 2 * u, 3.4 * u).fill(0x1a1020);
    } else {
      head.moveTo(headX - 13 * u, headY + 2 * u).quadraticCurveTo(headX - 8 * u, headY + 6 * u, headX - 3 * u, headY + 2 * u).stroke({ width: 2 * u, color: 0x1a1020 });
      head.moveTo(headX + 3 * u, headY + 2 * u).quadraticCurveTo(headX + 8 * u, headY + 6 * u, headX + 13 * u, headY + 2 * u).stroke({ width: 2 * u, color: 0x1a1020 });
    }
  };
  drawHead(false);

  const impact = new Graphics();
  const phantom = new Container();
  const phantomBody = new Graphics();
  drawDoomscroller(phantomBody);
  phantom.addChild(phantomBody);
  phantom.scale.set(u);
  const bubbleLayer = new Container();
  const bitsLayer = new Container();
  const pillow = new Container();
  const pillowBody = new Graphics();
  drawPillow(pillowBody);
  pillow.addChild(pillowBody);
  pillow.scale.set(u);
  pillow.visible = false;
  const ring = new Graphics();
  // Lights out: the room darkens once it bursts, then lifts as the next one drifts in.
  const dark = new Graphics().rect(-edge, -edge, W + edge * 2, H + edge * 2).fill(0x000000);
  dark.alpha = 0;
  scene.addChild(back, winMoon, bed, head, blanket, impact, phantom, bubbleLayer, dark, bitsLayer, ring, pillow);

  // ---- HUD ----
  const pips = new Graphics();
  const pipsY = o.hudTop + 14;
  const hint = bigText('SWIPE THEM AWAY', 18 * u, 0xffffff, 0x000000, 18 * u * 0.18);
  // Below the bed, clear of the bubbles' path and the pillow under the finger.
  hint.position.set(W / 2, H * 0.94);
  hud.addChild(pips, hint);

  // ---- State ----
  const home = { x: W / 2, y: H * 0.3 };
  let state: State = 'wave';
  const ph = { x: home.x, y: home.y, t: 0, squash: 0, rise: 1, alpha: 1 };
  let wave = 1;
  let slams = 0;
  let bursts = 0;
  let swiped = 0;
  let arrived = 0;
  let flops = 0;
  let impactFrames = 0;
  let bubbles: Bubble[] = [];
  let bits: Bit[] = [];
  let charge = 0;
  let held: { id: number; t: number; x: number; y: number } | null = null;
  let slam: { from: { x: number; y: number }; t: number; charge: number } | null = null;
  let timer = 0;
  /** Seconds the pillow stays squashed on the Doomscroller after it lands. */
  let pillowStay = 0;
  const PILLOW_STAY_S = 0.3;
  let stir = 0;
  let shake = 0;
  let stopUntil = 0;
  let impactUntil = 0;
  let impactLen = 1;
  let impactAt = { x: 0, y: 0 };
  let last = performance.now();
  let raf = 0;
  let stopped = false;
  const ink = new ColorMatrixFilter();
  const fingers = new Map<number, { x: number; y: number; t: number }>();

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, jp: boolean, life: number, rot = 0) => {
    const t = bigText(text, size * u, fill, stroke, size * u * 0.18, jp ? JAPANESE : undefined);
    t.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    t.rotation = rot;
    words.addChild(t);
    bits.push({ view: t, x: t.x, y, vx: 0, vy: -18 * u, vr: 0, g: 0, drag: 0, sway: 0, t: 0, life });
  };

  /** White feathers: the clean choice, no blood. They burst out, slow down and drift as they fall. */
  const feathers = (x: number, y: number, n: number, v0: number, v1: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = lerp(v0, v1, Math.random()) * u;
      const view = new Graphics();
      drawFeather(view, lerp(7, 13, Math.random()) * u);
      view.rotation = Math.random() * Math.PI * 2;
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: Math.random() * 4 - 2, g: 70 * u, drag: 2.2, sway: lerp(20, 50, Math.random()) * u, t: 0, life: lerp(1.6, 3.2, Math.random()) });
    }
  };

  const sparks = (x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = lerp(160, 420, Math.random()) * u;
      const r = lerp(2, 4, Math.random()) * u;
      const view = new Graphics().poly([0, -r * 2, r, 0, 0, r * 2, -r, 0]).fill(0xffffff);
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: 0, g: 300 * u, drag: 0, sway: 0, t: 0, life: 0.4 });
    }
  };

  const startImpact = (x: number, y: number, len: number, stop: number, now: number) => {
    impactUntil = now + len * 1000;
    impactLen = len * 1000;
    impactAt = { x, y };
    stopUntil = Math.max(stopUntil, now + stop * 1000);
  };

  const startWave = () => {
    state = 'wave';
    const n = bubblesInWave(slams);
    bubbles = Array.from({ length: n }, (_, i) => {
      const view = makeBubble(wave * 3 + i, u);
      view.visible = false;
      bubbleLayer.addChild(view);
      return { view, from: { x: ph.x, y: ph.y }, t: 0, delay: 0.4 + i * BUBBLE_GAP_S, side: i % 2 ? -1 : 1, x: ph.x, y: ph.y, away: null };
    });
  };

  const land = (now: number) => {
    const r = afterSlam(slams);
    slams = r.slams;
    pillowStay = PILLOW_STAY_S;
    ph.squash = 1;
    if (r.burst) {
      state = 'burst';
      bursts++;
      timer = RESET_S;
      startImpact(ph.x, ph.y, BURST_IMPACT_S, BURST_STOP_S, now);
      shake = 16;
      play('pillow');
      play('poof');
      feathers(ph.x, ph.y, 90, 120, 520);
      sparks(ph.x, ph.y, 18);
      pop('ボフンッ', W / 2, H * 0.36, 40, 0xffffff, 0x000000, true, 1.2, 0.08);
      pop('LIGHTS OUT', W / 2, H * 0.44, 34, 0xdfe4ff, 0x2a2f9a, false, 1.8, -0.06);
    } else {
      state = 'slamming';
      timer = NEXT_WAVE_S;
      startImpact(ph.x, ph.y, SLAM_IMPACT_S, SLAM_STOP_S, now);
      shake = 10;
      play('pillow');
      feathers(ph.x, ph.y, 14, 80, 260);
      sparks(ph.x, ph.y, 8);
      pop('ボフッ', ph.x + 40 * u, ph.y - 90 * u, 32, 0xffffff, 0x000000, true, 0.7, -0.15);
    }
  };

  const report = () => {
    const d = host.dataset;
    d.state = state;
    d.wave = String(wave);
    d.slams = String(slams);
    d.bursts = String(bursts);
    d.swiped = String(swiped);
    d.arrived = String(arrived);
    d.flops = String(flops);
    d.charge = charge.toFixed(2);
    d.impactFrames = String(impactFrames);
    const flying = bubbles.filter((b) => !b.away && b.delay <= 0);
    d.inFlight = String(flying.length);
    d.waiting = String(bubbles.filter((b) => !b.away && b.delay > 0).length);
    // The bubble nearest the sleeper, for a test's finger to swipe through.
    const next = flying.sort((a, b) => b.t - a.t)[0];
    d.target = next ? `${Math.round(next.x)},${Math.round(next.y)}` : '';
    d.phantomX = String(Math.round(ph.x));
    d.phantomY = String(Math.round(ph.y));
    d.awake = stir > 0 ? '1' : '0';
  };

  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    const dt = now < stopUntil ? 0 : realDt;

    // The Doomscroller drifts and bobs; after a burst a new one fades in from above.
    ph.t += dt;
    ph.x = home.x + Math.sin(ph.t * 0.7) * W * 0.18;
    ph.y = home.y + Math.sin(ph.t * 1.6) * 10 * u - (1 - ph.rise) * 120 * u;
    ph.squash = Math.max(0, ph.squash - dt * 3);

    if (state === 'wave') {
      for (const b of bubbles) {
        if (b.away) {
          b.away.t += dt;
          b.x += b.away.vx * dt;
          b.y += b.away.vy * dt;
          b.view.rotation += (b.away.vx > 0 ? 6 : -6) * dt;
          b.view.alpha = clamp(1 - b.away.t / 0.4);
        } else if (b.delay > 0) {
          b.delay -= dt;
          b.from = { x: ph.x, y: ph.y };
          if (b.delay <= 0) {
            b.view.visible = true;
            play('ping');
          }
        } else {
          b.t += dt / BUBBLE_FLIGHT_S;
          const p = clamp(b.t);
          // An arc down to the sleeper's head, swinging out to one side on the way.
          b.x = lerp(b.from.x, headX, p) + Math.sin(p * Math.PI) * 70 * u * b.side;
          b.y = lerp(b.from.y + 40 * u, headY - 30 * u, easeOut(p));
          b.view.scale.set(u * lerp(0.55, 1, clamp(p * 3)));
          b.view.rotation = Math.sin(ph.t * 5 + b.delay) * 0.06;
          if (p >= 1) {
            arrived++;
            stir = 0.9;
            play('ping');
            pop('!?', headX + 34 * u, headY - 40 * u, 22, 0xffd84d, 0x000000, false, 0.6);
            b.away = { vx: 0, vy: -40 * u, t: 0.2 };
          }
        }
        b.view.position.set(b.x, b.y);
      }
      const gone = bubbles.filter((b) => b.away && b.away.t >= 0.4);
      for (const b of gone) b.view.destroy({ children: true });
      bubbles = bubbles.filter((b) => !(b.away && b.away.t >= 0.4));
      if (bubbles.length === 0) {
        state = 'open';
        pop('NOW!', W / 2, H * 0.48, 26, 0xffffff, 0x2a2f9a, false, 0.8);
      }
    } else if (state === 'windup' && held) {
      charge = windUp((now - held.t) / 1000);
    } else if (state === 'slamming' && slam) {
      slam.t += dt;
      const p = clamp(slam.t / SLAM_FLIGHT_S);
      pillow.visible = true;
      pillow.position.set(lerp(slam.from.x, ph.x, p), lerp(slam.from.y, ph.y, easeOut(p)));
      pillow.rotation = lerp(-1.2 * slam.charge, 0.4, p);
      pillow.scale.set(u * lerp(1.3, 1.6, p));
      if (p >= 1) {
        slam = null;
        land(now);
      }
    } else if (state === 'slamming') {
      timer -= dt;
      if (timer <= 0) {
        wave++;
        startWave();
      }
    } else if (state === 'burst') {
      timer -= dt;
      dark.alpha = Math.min(0.45, dark.alpha + dt * 1.5);
      if (timer <= 0) {
        state = 'rising';
        slams = 0;
        wave = 1;
        ph.rise = 0;
        pop('AGAIN', W / 2, H * 0.14, 20, 0xffffff, 0x000000, false, 1);
      }
    } else if (state === 'rising') {
      ph.rise = Math.min(1, ph.rise + dt / RISE_S);
      dark.alpha = Math.max(0, dark.alpha - dt);
      if (ph.rise >= 1) startWave();
    }

    stir = Math.max(0, stir - dt);
    drawHead(stir > 0);

    for (const b of bits) {
      b.t += dt;
      const k = Math.exp(-b.drag * dt);
      b.vx *= k;
      b.vy = b.vy * k + b.g * dt;
      b.x += b.vx * dt + (b.sway ? Math.cos(b.t * 3 + b.vr) * b.sway * dt : 0);
      b.y += b.vy * dt;
      b.view.position.set(b.x, b.y);
      if (b.sway) b.view.rotation = Math.sin(b.t * 3 + b.vr) * 0.8;
      else b.view.rotation += b.vr * dt;
      if (b.view instanceof Text) b.view.scale.set(b.t < 0.12 ? lerp(1.9, 1, easeOutBack(b.t / 0.12)) : 1);
      b.view.alpha = b.t > b.life * 0.7 ? clamp(1 - (b.t - b.life * 0.7) / (b.life * 0.3)) : 1;
      if (b.t >= b.life) b.view.destroy();
    }
    bits = bits.filter((b) => b.t < b.life);

    // Draw the Doomscroller where it is now: squashed by a slam, gone while burst.
    phantom.visible = state !== 'burst';
    phantom.alpha = ph.rise;
    const sq = Math.sin(ph.squash * Math.PI * 2) * ph.squash;
    phantom.scale.set(u * (1 + 0.3 * sq), u * (1 - 0.3 * sq));
    phantom.position.set(ph.x, ph.y);

    // The pillow: held under the finger while it winds back, trembling once it is wound all the way.
    ring.clear();
    if (state === 'windup' && held) {
      const tremble = charge >= 1 ? (Math.random() * 2 - 1) * 3 * u : 0;
      pillow.visible = true;
      pillow.position.set(held.x + tremble, held.y + 40 * u - charge * 30 * u);
      pillow.rotation = -1.2 * charge;
      pillow.scale.set(u * (1 + 0.3 * charge));
      ring.arc(held.x, held.y + 40 * u, 74 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge).stroke({ width: 6 * u, color: charge >= 1 ? 0xffffff : 0x9fb0ff });
    } else if (state === 'open') {
      pillow.visible = true;
      pillow.position.set(W / 2, H * 0.68 + Math.sin(ph.t * 3) * 4 * u);
      pillow.rotation = 0;
      pillow.scale.set(u);
    } else if (pillowStay > 0) {
      // It stays where it hit, squashed flat against the face, then fades.
      pillowStay = Math.max(0, pillowStay - dt);
      pillow.visible = true;
      pillow.position.set(ph.x, ph.y + 10 * u);
      pillow.rotation = 0.2;
      pillow.scale.set(u * 1.9, u * 1.1);
      pillow.alpha = clamp(pillowStay / (PILLOW_STAY_S * 0.5));
    } else if (state !== 'slamming' || !slam) {
      pillow.visible = false;
    }
    if (pillowStay <= 0) pillow.alpha = 1;

    pips.clear();
    for (let i = 0; i < SLAMS_TO_BURST; i++) {
      const x = W / 2 + (i - (SLAMS_TO_BURST - 1) / 2) * 30 * u;
      pips.roundRect(x - 11 * u, pipsY, 22 * u, 14 * u, 6 * u).fill(i < slams ? 0xffffff : { color: 0xffffff, alpha: 0.18 });
    }
    hint.visible = state === 'wave' || state === 'open' || state === 'windup';
    hint.text = state === 'wave' ? 'SWIPE THEM AWAY' : state === 'open' ? 'HOLD TO WIND UP' : charge >= 1 ? 'LET GO!' : 'HOLD…';

    // The impact frame: the first half in negative, the second in black and white, spokes from the hit.
    impact.clear();
    if (now < impactUntil) {
      const invert = impactUntil - now > impactLen / 2;
      ink.matrix = inkMatrix(invert);
      scene.filters = [ink];
      rays(impact, impactAt.x, impactAt.y, invert ? 0xffffff : 0x000000, 30, 80 * u, Math.hypot(W, H));
      impactFrames++;
    } else {
      scene.filters = [];
    }

    const sxk = (Math.random() * 2 - 1) * shake;
    const syk = (Math.random() * 2 - 1) * shake;
    shake = Math.max(0, shake - realDt * 40);
    stage.position.set(sxk, syk);
    app.render();
    report();
    if (!stopped) raf = requestAnimationFrame(frame);
  };

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (state === 'open' && !held) {
      held = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY };
      state = 'windup';
      charge = 0;
    }
  };

  const onMove = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const now = performance.now();
    if (state === 'wave') {
      const a = { x: f.x / u, y: f.y / u };
      const b = { x: e.clientX / u, y: e.clientY / u };
      for (const bub of bubbles) {
        if (bub.away || bub.delay > 0) continue;
        if (!swipes(a, b, (now - f.t) / 1000, { x: bub.x / u, y: bub.y / u }, BUBBLE_R)) continue;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        bub.away = { vx: ((b.x - a.x) / len) * 900 * u, vy: ((b.y - a.y) / len) * 900 * u, t: 0 };
        swiped++;
        play('whoosh');
        sparks(bub.x, bub.y, 6);
        pop('シュッ', bub.x, bub.y - 30 * u, 22, 0xffffff, 0x000000, true, 0.5, -0.1);
      }
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now });
  };

  const onUp = (e: PointerEvent) => {
    sound.unlock();
    fingers.delete(e.pointerId);
    if (!held || held.id !== e.pointerId) return;
    const from = { x: held.x, y: held.y + 40 * u - charge * 30 * u };
    held = null;
    if (e.type !== 'pointercancel' && releaseOf(charge) === 'slam') {
      state = 'slamming';
      slam = { from, t: 0, charge };
      play('whoosh');
    } else {
      state = 'open';
      flops++;
      play('flop');
    }
    charge = 0;
  };

  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  startWave();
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
