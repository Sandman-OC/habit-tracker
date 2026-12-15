import { ColorMatrixFilter, Container, Graphics, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { createImpact, FINISHER_HIT, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { drawCouchBones, drawCouchXray, drawCrouch, drawFoldedWraith, drawKicker, drawRunner, drawSpring, drawWraith, drawWraithShape, WALK_YELLOW } from './drawings.ts';
import {
  atTop,
  breaksAt,
  eyeOpenOf,
  grabSwing,
  kickMeter,
  leanOf,
  newRun,
  paceOf,
  reachOf,
  sideOf,
  stepRun,
  tapRun,
  WINDUP_RATE,
  WINDUP_S,
  XRAY_BEAT_MS,
  XRAY_BREAKS,
  XRAY_MS,
  type GrabBeat,
  type Run,
  type Side,
} from './rules.ts';

/**
 * Couch Escape: run down a night street from the Couch Wraith by tapping the
 * left and right halves of the screen in turn. Slow down and its cushion
 * hands close in; if they reach you it drags you back and you start again.
 * Hold top speed for about 5 seconds and the kick starts: a slow-motion
 * wind-up zoomed on the runner, the leap, a Finisher freeze on contact, then
 * an x-ray in which the couch's wooden frame breaks like bones in three
 * beats, and back in colour the Wraith folds round the foot and flies off
 * shedding stuffing and springs. It sews itself back together a few seconds
 * later. There is no score and no timer.
 *
 * Time comes from the impact kit's clock (impact.ts), driven by
 * requestAnimationFrame's, so a test that controls the page clock can step it
 * frame by frame. World time stops in a freeze and crawls in slow motion;
 * the impact frames, shake, words and the x-ray's beats run on real time.
 */

export interface CouchOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface CouchGame {
  stop(): void;
}

/** World seconds the flying kick takes from the runner's spot to the Wraith. */
const KICK_FLY_S = 0.45;
/** World seconds from the burst until a new Wraith has sewn itself together. */
const RESPAWN_S = 3;
/** Seconds the caught runner is held before the run starts over. */
const CAUGHT_S = 1.6;
/** Seconds a stumble's trip takes, from catching a toe to running again. */
const TRIP_S = 0.45;
/** Street pixels per second at full speed, per unit of the phone's size. */
const RUN_PX = 900;
const MAX_DT = 0.05;

/** The wind-up: no impact frame, just the world slowed for WINDUP_S while the camera closes on the runner. */
const WINDUP: ImpactPreset = { name: 'light', looks: [], frameMs: 1, freezeMs: 0, slowMs: WINDUP_S * 1000, slowRate: WINDUP_RATE, punch: 0, shake: 0, cue: 'charge' };
/**
 * One x-ray beat: a held blue-white impact frame of the bones, a punch toward
 * the break and a crunch, the world frozen for the beat. Ranked as a
 * Finisher, so the kick's own Finisher, still in slow motion, lets it in.
 */
const XRAY_BEAT: ImpactPreset = { name: 'finisher', looks: ['tint'], frameMs: 110, freezeMs: XRAY_BEAT_MS, slowMs: 0, slowRate: 1, punch: 0.16, shake: 24, cue: 'beam-crack' };
/** The last beat lets go into slow motion, so the fold and fly-off start slowly. */
const XRAY_LAST: ImpactPreset = { ...XRAY_BEAT, slowMs: 1200, slowRate: 0.3, shake: 30 };
const XRAY_TINT = 0xbfe6ff;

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
  /** Dust fades from the start and swells; stuffing holds, then fades. */
  dust?: boolean;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

type Phase = 'ready' | 'running' | 'caught' | 'windup' | 'kick' | 'xray' | 'burst';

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
  // The x-ray's deep blue-black, over the street and under the couch and runner.
  const xrayDim = new Graphics().rect(-W, -H, W * 3, H * 3).fill(0x040818);
  xrayDim.visible = false;
  const rings = new Graphics();
  const wraith = new Graphics();
  const runner = new Graphics();
  const focus = new Graphics();
  const fx = new Container();
  scene.addChild(back, xrayDim, rings, wraith, runner, fx, focus);
  const impact = createImpact({ host, scene, W, H, sound });
  // The camera: the wind-up's zoom on the runner and each stride's bob, around everything the kit punches and shakes.
  const camera = new Container();
  camera.addChild(scene, impact.layer);
  const words = new Container();
  const hud = new Graphics();
  const hint = bigText('TAP LEFT · RIGHT', Math.min(W * 0.06, 24), 0xffffff, 0x000000, 5);
  hint.position.set(W / 2, H * 0.78);
  const kickLabel = bigText('KICK', Math.min(W * 0.04, 15), 0xffffff, 0x000000, 3);
  const padL = bigText('L', 26 * u, 0xffffff, 0x000000, 4);
  const padR = bigText('R', 26 * u, 0xffffff, 0x000000, 4);
  stage.addChild(camera, words, hud, hint, kickLabel, padL, padR);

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
  /** World seconds in the phase. */
  let phaseT = 0;
  /** Real milliseconds in the phase. */
  let phaseMs = 0;
  let kicks = 0;
  let catches = 0;
  let strides = 0;
  let stumbles = 0;
  let breaks = 0;
  let tripLeft = 0;
  let bob = 0;
  let grabT = 0;
  let grabBeat: GrabBeat = 'rest';
  let grabs = 0;
  let wraithAlpha = 1;
  let kickFrom = { x: runnerX, y: groundY };
  let hitWraith = { x: 0, y: 0 };
  let hitAt = { x: 0, y: 0 };
  let fly = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, age: 0 };
  let shedLeft = 0;
  let stopped = false;
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number }[] = [];
  let ring: { at: { x: number; y: number }; age: number } | null = null;

  // Brightness to dim blue: the runner's look in the x-ray. A tint would turn the yellow top green.
  const shadow = new ColorMatrixFilter();
  const lum = [0.3, 0.59, 0.11, 0];
  shadow.matrix = [...lum.map((v) => v * 0.15), 0.02, ...lum.map((v) => v * 0.3), 0.05, ...lum.map((v) => v * 0.65), 0.12, 0, 0, 0, 0.8, 0] as unknown as ColorMatrixFilter['matrix'];

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  /**
   * Where the Wraith's seat floats: further left the bigger the gap. From
   * the leap it lunges back on screen to meet you, so the kick lands where
   * it can be seen whole.
   */
  const wraithPos = () => {
    const x = lerp(W * 0.26, -W * 0.12, run.gap);
    const lunge = phase === 'kick' ? easeOut(clamp(phaseT / KICK_FLY_S)) : phase === 'xray' || phase === 'burst' ? 1 : 0;
    return { x: lerp(x, W * 0.24, lunge), y: groundY - 110 * wraithScale + Math.sin(world * 2.4) * 8 * u };
  };

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number; label?: string } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.2;
    view.label = opts.label ?? '';
    words.addChild(view);
    // Capped so the pop-in's first, larger frame, which a freeze holds, stays inside the screen.
    const pop = Math.min(opts.pop ?? 1.8, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -20, pop });
  };

  const spawn = (x: number, y: number, n: number, k: { v0: number; v1: number; gravity: number; drag: number; life: number; up?: number; spread?: [number, number]; dust?: boolean; draw: (g: Graphics, i: number) => void }) => {
    for (let i = 0; i < n; i++) {
      const [a0, a1] = k.spread ?? [0, Math.PI * 2];
      const a = lerp(a0, a1, Math.random());
      const v = lerp(k.v0, k.v1, Math.random()) * u;
      const g = new Graphics();
      k.draw(g, i);
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (k.up ?? 120) * u, gravity: k.gravity * u, drag: k.drag, spin: (Math.random() - 0.5) * 8, age: 0, life: k.life * (0.7 + Math.random() * 0.6), dust: k.dust });
    }
  };

  /** A tuft of stuffing: a few overlapping white puffs. */
  const tuft = (g: Graphics) => {
    const r = (5 + Math.random() * 7) * u;
    for (let j = 0; j < 4; j++) g.circle((Math.random() - 0.5) * r * 1.6, (Math.random() - 0.5) * r * 1.2, r * (0.6 + Math.random() * 0.5)).fill(j % 2 ? 0xffffff : 0xf1eef6);
  };
  const scrap = (g: Graphics, i: number) => g.roundRect(-8 * u, -6 * u, 16 * u, 12 * u, 3 * u).fill(i % 2 ? 0x9c86bd : 0x6e5a8c).stroke({ width: 2, color: 0x111018 });
  const spring = (g: Graphics) => drawSpring(g, u * (0.9 + Math.random() * 0.5));
  const puff = (g: Graphics) => g.circle(0, 0, (5 + Math.random() * 5) * u).fill(0xb9ad98);

  /** A footfall's dust, kicked back off the heel. */
  const footDust = (n: number) => spawn(runnerX - 6 * runnerScale, groundY - 4 * u, n, { v0: 40, v1: 120, gravity: -20, drag: 3, life: 0.45, up: 20, spread: [Math.PI * 0.85, Math.PI * 1.15], dust: true, draw: puff });

  const clearWords = () => {
    for (const f of floaters) f.view.destroy({ children: true });
    floaters.length = 0;
  };

  /** The struck Wraith in one colour, where it was hit, for the Finisher's frames. */
  const wraithInk = (g: Graphics, colour: number) => {
    g.save();
    // Scale first: Pixi's scaleTransform scales any translation already set.
    g.scaleTransform(wraithScale).translateTransform(hitWraith.x, hitWraith.y);
    drawWraithShape(g, colour);
    g.restore();
  };
  /** The couch's bones in one colour, with the breaks so far, for an x-ray beat's frame. */
  const bonesInk = (g: Graphics, colour: number) => {
    g.save();
    g.scaleTransform(wraithScale).translateTransform(hitWraith.x, hitWraith.y);
    drawCouchBones(g, breaks, 1, colour, false);
    g.restore();
  };
  /** Where each break lands, in the couch's own units: the backrest beam's middle, the spine rail's, and the legs. */
  const BREAK_AT = [
    { x: -8, y: -86 },
    { x: 6, y: 20 },
    { x: 0, y: 40 },
  ];
  const BREAK_WORD = ['バキッ', 'ボキッ', 'メキャッ'];

  /** Foot meets couch: the Finisher freeze, then the x-ray. */
  const contact = () => {
    clearWords();
    phase = 'xray';
    phaseT = 0;
    phaseMs = 0;
    breaks = 0;
    kicks++;
    hitWraith = wraithPos();
    hitAt = { x: hitWraith.x, y: hitWraith.y - 40 * wraithScale };
    impact.hit(FINISHER_HIT, { at: hitAt, silhouette: wraithInk, tint: WALK_YELLOW });
    play('smash');
    floatText('ドッ', Math.min(W * 0.2, 80), 0xffffff, 0x2a1840, W * 0.5, H * 0.24, 0.9, { jp: true, vy: 0, pop: 2, rot: -0.1, label: 'xray-word' });
  };

  /** One x-ray beat: the next part of the frame gives way. */
  const xrayBeat = () => {
    breaks++;
    const b = BREAK_AT[breaks - 1]!;
    const at = { x: hitWraith.x + b.x * wraithScale, y: hitWraith.y + b.y * wraithScale };
    impact.hit(breaks === XRAY_BREAKS.length ? XRAY_LAST : XRAY_BEAT, { at, silhouette: bonesInk, tint: XRAY_TINT });
    // One word on screen at a time: each break's replaces the last, the contact's ドッ included.
    for (const fl of floaters.filter((x) => x.view.label === 'xray-word')) fl.age = fl.life;
    const size = Math.min(W * (0.12 + 0.015 * breaks), 50 + 6 * breaks);
    floatText(BREAK_WORD[breaks - 1]!, size, 0xe8f6ff, 0x0a2a6a, W * (0.42 + 0.04 * breaks), H * 0.17, 1.1, { jp: true, vy: -6, pop: 1.8, rot: breaks % 2 ? -0.14 : 0.12, label: 'xray-word' });
  };

  /** Back to colour: the Wraith folds round the foot and flies off. */
  const burst = () => {
    clearWords();
    phase = 'burst';
    phaseT = 0;
    phaseMs = 0;
    fly = { x: hitWraith.x, y: hitWraith.y, vx: -1100 * u, vy: -620 * u, rot: 0, age: 0 };
    shedLeft = 1.4;
    shockwaves.push({ f: new ShockwaveFilter({ center: hitAt, amplitude: 36, wavelength: 260, speed: 1500, brightness: 1.3, radius: -1, time: 0 }), start: world, ms: 1.1 });
    ring = { at: { ...hitAt }, age: 0 };
    impact.shake(42 * u);
    // Clean, as chosen for every activity: white stuffing, springs, cushion scraps and white sparks, never blood.
    spawn(hitAt.x, hitAt.y, 70, { v0: 160, v1: 640, gravity: 160, drag: 1.6, life: 2.8, draw: tuft });
    spawn(hitAt.x, hitAt.y, 18, { v0: 240, v1: 700, gravity: 700, drag: 0.4, life: 2, draw: scrap });
    spawn(hitAt.x, hitAt.y, 12, { v0: 260, v1: 720, gravity: 800, drag: 0.4, life: 2, draw: spring });
    spawn(hitAt.x, hitAt.y, 30, { v0: 500, v1: 1100, gravity: 0, drag: 2, life: 0.45, draw: (g) => g.poly([0, -10 * u, 2.4 * u, 0, 0, 10 * u, -2.4 * u, 0]).fill(0xffffff) });
    floatText('ドガァァン', Math.min(W * 0.17, 72), 0xffffff, 0x2a1840, W * 0.5, H * 0.22, 2.2, { jp: true, vy: -6, pop: 2.1, rot: -0.1 });
    floatText('ESCAPED', Math.min(W * 0.11, 44), WALK_YELLOW, 0x000000, W * 0.5, H * 0.33, 2.4, { vy: -6, pop: 1.6, rot: 0 });
    sound.layer([
      { cue: 'smash', at: 0 },
      { cue: 'shockwave', at: 0 },
      { cue: 'stuffing', at: 60 },
      { cue: 'boom', at: 120 },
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
      bob = 1;
      footDust(3 + Math.round(run.speed * 4));
      play('step');
    } else {
      stumbles++;
      tripLeft = TRIP_S;
      impact.shake(5 * u);
      footDust(6);
      play('whiff');
      // One STUMBLE at a time: a run of them restarts it rather than stacking.
      const old = floaters.findIndex((f) => f.view.label === 'stumble');
      if (old >= 0) floaters.splice(old, 1)[0]!.view.destroy({ children: true });
      floatText('STUMBLE', Math.min(W * 0.045, 18), 0xffb4b4, 0x000000, runnerX, groundY - 150 * runnerScale, 0.7, { vy: -30, pop: 1.2, rot: 0, label: 'stumble' });
    }
  };
  host.addEventListener('pointerdown', onDown);

  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const f = impact.update(now);
    const dt = Math.min(MAX_DT, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    world += dt;
    phaseT += dt;
    phaseMs += f.realMs;
    const filters: Filter[] = [];

    if (phase === 'running' && dt > 0) {
      const step = stepRun(run, dt);
      run = step.run;
      if (step.outcome === 'kick') {
        phase = 'windup';
        phaseT = 0;
        phaseMs = 0;
        impact.hit(WINDUP, { at: { x: runnerX, y: groundY - 50 * runnerScale } });
        floatText('FLYING KICK', Math.min(W * 0.08, 32), WALK_YELLOW, 0x000000, W / 2, H * 0.2, 1.2, { vy: -10, pop: 1.6, rot: 0 });
      } else if (step.outcome === 'caught') {
        phase = 'caught';
        phaseT = 0;
        catches++;
        impact.shake(10 * u);
        play('thunk');
        floatText('GRABBED', Math.min(W * 0.075, 30), 0xd8c8ff, 0x000000, W / 2, H * 0.24, 1.4, { vy: -10, pop: 1.5, rot: 0 });
        floatText('Sit down. Just one more episode.', Math.min(W * 0.04, 15), 0xffffff, 0x000000, W / 2, H * 0.3, 1.4, { vy: -10, pop: 1.1, rot: 0 });
      }
    } else if (phase === 'caught' && phaseT >= CAUGHT_S) {
      phase = 'ready';
      run = newRun();
    } else if (phase === 'windup' && phaseMs >= WINDUP_S * 1000) {
      phase = 'kick';
      phaseT = 0;
      phaseMs = 0;
      kickFrom = { x: runnerX, y: groundY };
      play('kick');
    } else if (phase === 'kick' && phaseT >= KICK_FLY_S) {
      contact();
    } else if (phase === 'xray') {
      // The x-ray opens as the Finisher's freeze lets go; a beat every XRAY_BEAT_MS from there.
      const xms = phaseMs - FINISHER_HIT.freezeMs;
      while (breaks < breaksAt(xms)) xrayBeat();
      if (xms >= XRAY_MS) burst();
    } else if (phase === 'burst') {
      wraithAlpha = 0;
      if (phaseT >= RESPAWN_S) {
        phase = 'ready';
        run = newRun();
        breaks = 0;
        floatText('IT SEWED ITSELF BACK', Math.min(W * 0.05, 20), 0xd8c8ff, 0x000000, W / 2, H * 0.22, 1.4, { vy: -10, pop: 1.3, rot: 0 });
      }
    }
    if (phase === 'ready') wraithAlpha = Math.min(1, wraithAlpha + realDt * 2);
    else if (phase !== 'burst') wraithAlpha = 1;
    const xrayOn = phase === 'xray' && phaseMs >= FINISHER_HIT.freezeMs;

    // The street scrolls with speed; still while caught or waiting.
    const moving = phase === 'running' || phase === 'windup' || phase === 'kick';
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
    street.rect(-W, groundY, W * 3, H * 2 - groundY).fill(0x24222e);
    street.rect(-W, groundY, W * 3, 6 * u).fill(0x55526a);
    const dash = 90 * u;
    for (let x = -((scroll * 1) % dash) - dash * 4; x < W + dash * 4; x += dash) street.rect(x, groundY + 70 * u, dash * 0.5, 6 * u).fill(0x77748c);
    // Streetlights with pools of light, passing at the street's speed.
    const lampGap = 260 * u;
    for (let x = -((scroll * 1) % lampGap) + lampGap * 0.6 - lampGap; x < W + lampGap; x += lampGap) {
      street.poly([x, groundY - 160 * u, x - 50 * u, groundY + 30 * u, x + 50 * u, groundY + 30 * u]).fill({ color: 0xfff0b0, alpha: 0.07 });
      street.rect(x - 2 * u, groundY - 170 * u, 4 * u, 170 * u).fill(0x3c3a50);
      street.circle(x, groundY - 172 * u, 7 * u).fill(0xfff0b0);
    }
    // Speed lines across the screen, more of them and thicker the faster you run.
    lines.clear();
    if (moving && run.speed > 0.3) {
      const a = clamp((run.speed - 0.3) / 0.7);
      const n = Math.round(8 + 18 * a);
      for (let i = 0; i < n; i++) {
        const y = H * 0.08 + ((i * 97) % 100) * 0.0062 * H;
        const len = (80 + ((i * 53) % 160) + 120 * a) * u;
        const x = W - ((scroll * 2.2 + i * 211) % (W + len));
        lines.moveTo(x, y).lineTo(x + len, y).stroke({ width: 1 + 5 * a * a * (0.5 + (i % 3) * 0.35), color: i % 4 === 0 ? WALK_YELLOW : 0xffffff, alpha: 0.25 + 0.45 * a });
      }
    }

    // The Wraith: its grabs wind up, lunge and snap back while you run; its eyes widen as you speed up.
    const wp = wraithPos();
    wraith.clear();
    wraith.visible = phase !== 'burst' || fly.age < 2;
    wraith.alpha = phase === 'burst' ? 1 : wraithAlpha;
    wraith.tint = 0xffffff;
    let swing = 0;
    if (phase === 'running') {
      grabT += dt;
      const gs = grabSwing(grabT);
      if (gs.beat === 'lunge' && grabBeat !== 'lunge') {
        grabs++;
        play('lunge');
      }
      grabBeat = gs.beat;
      swing = gs.swing;
    } else {
      grabT = 0;
      grabBeat = 'rest';
    }
    if (phase === 'burst') {
      // Folded round the foot and flung off, tumbling, shedding as it goes.
      fly.age += dt;
      fly.vy += 1400 * u * dt;
      fly.x += fly.vx * dt;
      fly.y += fly.vy * dt;
      fly.rot -= 5 * dt;
      shedLeft -= dt;
      if (shedLeft > 0 && dt > 0 && Math.random() < 0.7) {
        spawn(fly.x, fly.y, 1, { v0: 40, v1: 160, gravity: 120, drag: 1.4, life: 2, draw: tuft });
        if (Math.random() < 0.3) spawn(fly.x, fly.y, 1, { v0: 60, v1: 200, gravity: 700, drag: 0.4, life: 1.6, draw: Math.random() < 0.5 ? spring : scrap });
      }
      drawFoldedWraith(wraith, Math.min(0.95, easeOut(clamp(fly.age / 0.25)) * 0.95));
      wraith.scale.set(wraithScale * lerp(1, 0.75, clamp(fly.age / 0.6)));
      wraith.position.set(fly.x, fly.y);
      wraith.rotation = fly.rot;
    } else if (xrayOn) {
      const since = phaseMs - FINISHER_HIT.freezeMs - (breaks - 1) * XRAY_BEAT_MS;
      drawCouchXray(wraith, breaks, easeOut(clamp(since / 220)), world * 3);
      wraith.scale.set(wraithScale);
      wraith.position.set(hitWraith.x, hitWraith.y);
      wraith.rotation = 0;
    } else if (wraith.visible) {
      const base = phase === 'caught' ? 1 : phase === 'ready' ? 0 : phase === 'running' ? reachOf(run.gap) : 0;
      const reach = phase === 'running' ? Math.min(0.97, base + swing * 0.5) : base;
      const armLength = Math.max(0, (runnerX - 30 * u - wp.x) / wraithScale - 170);
      drawWraith(wraith, reach, armLength, world * 3, phase === 'caught', phase === 'running' || phase === 'windup' || phase === 'kick' ? eyeOpenOf(phase === 'running' ? run.speed : 1) : 1);
      wraith.scale.set(wraithScale);
      const at = phase === 'xray' ? hitWraith : wp;
      wraith.position.set(at.x, at.y);
      // Leaning back into a grab's wind-up, forward into the lunge.
      wraith.rotation = swing * 0.25;
    }
    xrayDim.visible = xrayOn;

    // The runner: the run cycle, a trip on a stumble, the crouch, the flying kick, and the spring back.
    runner.clear();
    // In the x-ray the runner is a dim blue shadow, so the bones are what shows.
    runner.filters = xrayOn ? [shadow] : [];
    runner.scale.set(runnerScale);
    runner.rotation = 0;
    tripLeft = Math.max(0, tripLeft - realDt);
    const trip = tripLeft > 0 ? Math.sin(Math.PI * (1 - tripLeft / TRIP_S)) : 0;
    hitAt = phase === 'xray' || phase === 'burst' ? hitAt : { x: wp.x, y: wp.y - 40 * wraithScale };
    // The kicker's foot is about 64 units left of its hips: put the foot, not the hips, on the couch.
    const footOff = { x: 64 * runnerScale, y: -6 * runnerScale };
    if (phase === 'windup') {
      const p = easeOut(clamp(phaseMs / (WINDUP_S * 1000)));
      drawCrouch(runner, p);
      runner.scale.set(-runnerScale, runnerScale);
      runner.position.set(runnerX, groundY);
    } else if (phase === 'kick' || phase === 'xray' || (phase === 'burst' && phaseT < 0.3)) {
      const p = phase === 'kick' ? easeOut(clamp(phaseT / KICK_FLY_S)) : 1;
      const x = lerp(kickFrom.x, hitAt.x + footOff.x, p);
      const y = lerp(kickFrom.y - 70 * runnerScale, hitAt.y + footOff.y, p) - Math.sin(p * Math.PI) * 90 * u;
      drawKicker(runner);
      runner.position.set(x, y);
      runner.rotation = -0.2 * p;
      // A trail of the leap's speed behind the runner.
      if (phase === 'kick') {
        for (let i = 1; i <= 4; i++) {
          const q = Math.max(0, p - i * 0.06);
          const tx = lerp(kickFrom.x, hitAt.x + footOff.x, q) + 40 * runnerScale;
          const ty = lerp(kickFrom.y - 70 * runnerScale, hitAt.y + footOff.y, q) - Math.sin(q * Math.PI) * 90 * u - 20 * runnerScale;
          runner.circle((tx - x) / runnerScale, (ty - y) / runnerScale, 14 - i * 2).fill({ color: WALK_YELLOW, alpha: 0.3 - i * 0.06 });
        }
      }
    } else if (phase === 'burst' && phaseT < 0.9) {
      // After the hit the runner springs off the burst and lands back in its spot on the street.
      const p = easeOut((phaseT - 0.3) / 0.6);
      drawRunner(runner, strideShown, 0, leanOf(0));
      runner.position.set(lerp(hitAt.x + footOff.x, runnerX, p), lerp(hitAt.y + 70 * runnerScale, groundY, p) - Math.sin(p * Math.PI) * 60 * u);
    } else {
      strideShown += (stride - strideShown) * Math.min(1, realDt * 14);
      const speed = phase === 'running' ? run.speed : 0;
      // Up between footfalls, down as each foot lands.
      const lift = Math.abs(Math.sin(strideShown)) * (4 + 10 * speed) * u;
      const back = phase === 'caught' ? -easeOut(clamp(phaseT / 0.5)) * 40 * u : 0;
      drawRunner(runner, strideShown, speed, leanOf(speed), trip);
      runner.rotation = 0.25 * trip;
      runner.position.set(runnerX + back - 6 * u * trip, groundY - lift + 6 * u * trip);
    }

    // The wind-up's focus lines: streaks closing on the runner from every side.
    focus.clear();
    if (phase === 'windup') {
      const p = clamp(phaseMs / (WINDUP_S * 1000));
      const cx = runnerX;
      const cy = groundY - 50 * runnerScale;
      const far = Math.hypot(W, H);
      for (let j = 0; j < 36; j++) {
        const a = (j / 36) * Math.PI * 2 + (j % 3) * 0.05;
        const r0 = lerp(far * 0.5, 80 * u, easeOut(p)) + (j % 4) * 18 * u;
        focus.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0).lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far).stroke({ width: 2 + (j % 3) * 1.5, color: j % 5 === 0 ? WALK_YELLOW : 0xffffff, alpha: 0.55 });
      }
    }

    // The burst's ring: a huge white shockwave rolling out along the ground and up.
    rings.clear();
    if (ring) {
      ring.age += dt;
      const p = clamp(ring.age / 0.9);
      const r = easeOut(p) * Math.max(W, H) * 0.9;
      rings.circle(ring.at.x, ring.at.y, r).stroke({ width: 22 * (1 - p) + 2, color: 0xffffff, alpha: 1 - p });
      rings.ellipse(ring.at.x, groundY, r * 1.2, r * 0.22).stroke({ width: 10 * (1 - p) + 2, color: 0xfff6c8, alpha: 0.8 * (1 - p) });
      if (p >= 1) ring = null;
    }

    // Stuffing, scraps, springs, sparks and dust: stuffing drifts down slowly as it would.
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
      const k = b.age / b.life;
      if (b.dust) {
        b.g.alpha = 0.7 * (1 - k);
        b.g.scale.set(0.6 + k * 1.2);
      } else b.g.alpha = clamp(1 - (k - 0.75) / 0.25);
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i]!;
      fl.age += realDt;
      const p = fl.age / fl.life;
      if (p >= 1) {
        fl.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      fl.view.y += fl.vy * realDt;
      fl.view.scale.set(p < 0.15 ? lerp(fl.pop, 1, easeOutBack(p / 0.15)) : 1);
      fl.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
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
    if (f.ink) filters.push(f.ink);
    scene.filters = filters;

    // The camera: closing on the runner through the wind-up and letting go at the leap; closing on the couch
    // through the x-ray and letting go at the burst; a bob down on each footfall.
    bob = Math.max(0, bob - realDt * 7);
    const xrayIn = phase === 'xray' ? clamp((phaseMs - FINISHER_HIT.freezeMs) / 200) : phase === 'burst' ? 1 - clamp(phaseMs / 300) : 0;
    const windIn = phase === 'windup' ? easeOut(clamp(phaseMs / (WINDUP_S * 1000))) : 0;
    const zoom = 0.35 * windIn + 0.6 * easeOut(xrayIn);
    const zx = xrayIn > 0 ? hitWraith.x : runnerX;
    const zy = xrayIn > 0 ? hitWraith.y - 20 * wraithScale : groundY - 50 * runnerScale;
    camera.pivot.set(zx, zy);
    camera.scale.set(1 + zoom);
    // The wind-up pulls toward the middle no further than the zoom adds at each edge, so the street still fills
    // the screen; the x-ray's blue-black covers everything, so it brings the couch right to the middle.
    const px = xrayIn > 0 ? lerp(0, W / 2 - zx, easeOut(xrayIn)) : Math.max(-(W - zx) * zoom, (W / 2 - zx) * zoom);
    const py = xrayIn > 0 ? lerp(0, H * 0.45 - zy, easeOut(xrayIn)) : Math.max(-(H - zy) * zoom, (H / 2 - zy) * zoom);
    camera.position.set(zx + px, zy + py + bob * bob * (3 + 6 * run.speed) * u);

    // HUD: the kick meter over the street, and the two thumb pads, the next one lit.
    hud.clear();
    const meterW = W * 0.56;
    const meterX = (W - meterW) / 2;
    const meterY = H * 0.86;
    const k = phase === 'windup' || phase === 'kick' || phase === 'xray' || phase === 'burst' ? 1 : kickMeter(run);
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
    host.dataset.trip = tripLeft > 0 ? '1' : '0';
    host.dataset.grab = grabBeat;
    host.dataset.grabs = String(grabs);
    host.dataset.kicks = String(kicks);
    host.dataset.catches = String(catches);
    host.dataset.xray = xrayOn ? '1' : '0';
    host.dataset.breaks = String(breaks);
    host.dataset.zoom = zoom.toFixed(2);
    host.dataset.stuffing = String(bits.filter((b) => !b.dust).length);
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.kicks = '0';
  host.dataset.breaks = '0';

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
