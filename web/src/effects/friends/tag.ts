import { ColorMatrixFilter, Container, Graphics, Text, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { createImpact } from '../impact.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Loop, Sound } from '../sound.ts';
import { drawFighter, drawHand, drawShade, drawShadeCracking, FRIENDS, saturationMatrix, YOU, type Friend, type Pose } from './figures.ts';
import { BRACE_S, chargeAt, firesOnRelease, GOOD_MS, gradeTap, HAND_EVERY_S, isFull, REFORM_AFTER_S, stepMeter, TRAVEL_S, TWIN_WAVE_HIT, type Grade } from './rules.ts';

/**
 * Tag Team: friends' hands slide in from the sides toward the centre ring;
 * tap as one reaches it to land a high-five. Clean timing charges your
 * ENERGY and brings colour back to the scene the Loner Shade drains, and an
 * aura grows round you and your first friend. A full meter stops the hands:
 * the two of you step forward and cup your hands, and holding anywhere
 * charges a ball of light between them. Let go once it is full and the Twin
 * Wave fires: the shade braces against the beam, breaks through ten impact
 * frames and blows apart into dark fragments, then gathers itself back for
 * another go. No score and no timer.
 *
 * The hands, the charge, the beam and every fragment move on the impact
 * kit's world time (impact.ts), so they stop in its freeze; words move on
 * real time and stay readable. Time comes from requestAnimationFrame's
 * clock, as in the other activities, so a test that controls the page clock
 * can step it frame by frame.
 */

export interface TagOptions {
  /** The element the canvas goes into; its data attributes report the state. */
  host: HTMLElement;
  friends: number;
  sound: Sound;
}

export interface Tag {
  stop(): void;
}

/**
 * play: high-fives. ready: the meter is full and the two of you wait, hands
 * cupped. charging: a finger is held down. wave: the beam is out and the
 * shade holds it back. burst: it has blown apart. reform: it gathers again.
 */
type Phase = 'play' | 'ready' | 'charging' | 'wave' | 'burst' | 'reform';

interface Hand {
  /** -1 slides in from the left edge, 1 from the right. */
  side: -1 | 1;
  friend: number;
  /** World seconds when the palm reaches the ring's centre. */
  arrive: number;
  state: 'coming' | 'hit' | 'missed';
  resolvedAt: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  w: number;
  h: number;
  c: number;
  t: number;
  life: number;
}

interface Floater {
  view: Container;
  /** Real seconds since it popped. */
  age: number;
  life: number;
  pop: number;
  shake: number;
}

/** A piece of the shade, flung out when it blows apart and pulled home as it re-forms. */
interface Fragment {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  /** Its corners about its centre. */
  pts: number[];
  /** Where it sits in the shade, from the shade's centre, in screen pixels. */
  homeX: number;
  homeY: number;
  /** Where it was when the shade began to gather it back. */
  fromX: number;
  fromY: number;
  fromRot: number;
}

interface Rock {
  x: number;
  ground: number;
  y: number;
  lift: number;
  size: number;
  rot: number;
  spin: number;
  pts: number[];
  vx: number;
  vy: number;
  flung: boolean;
}

interface Mote {
  fromX: number;
  fromY: number;
  c: number;
  t: number;
  life: number;
  curve: number;
}

/** A tap further than this from every hand's arrival is a stray touch, not a try: it costs nothing. */
const STRAY_MS = 450;
/** World seconds the two of you take to step forward and cup your hands once the meter is full. */
const STEP_S = 0.5;
/** World seconds the beam takes to cross from your hands to the shade. */
const REACH_S = 0.18;
/** World seconds the shade takes to gather back from its fragments. */
const REFORM_S = 1.1;
/** How far, in CSS pixels, the beam drives the shade back while it braces. */
const PUSH_PX = 56;
/** The scene keeps this much colour with an empty meter: grey but still readable. */
const MIN_SAT = 0.12;
const PINK = 0xff5fa2;
const BLUE = 0x58d0ff;
const LIGHT = 0xbff0ff;
const SHADE_DARK = 0x1b1726;
const SHADE_EDGE = 0x4a3f66;
const CONFETTI = [0xff5fa2, 0x3fc6ff, 0xffc83d, 0x7ce06a, 0xb07cff, 0xffffff];
const FRAGMENTS = 64;

export async function startTagTeam(o: TagOptions): Promise<Tag> {
  const app = await getPixi();
  const { host, sound, friends } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout ----
  const ring = { x: W / 2, y: H * 0.6, r: Math.min(W * 0.11, 44) };
  const shadeHome = { x: W / 2, y: H * 0.27 };
  const shadeScale = Math.min((W * 0.5) / 220, (H * 0.3) / 290);
  const handScale = Math.min(1, W / 390);
  const meterBox = { x: W * 0.12, y: H * 0.76, w: W * 0.76, h: 14 };
  // You and your first friend stand side by side at the bottom; the others wait behind, smaller.
  const fs = Math.min(0.62, (H * 0.15) / 140, (W / 393) * 0.62);
  const pair = {
    restX: 44 * fs,
    restFeet: H * 0.985,
    upX: 46 * fs,
    upFeet: H * 0.935,
  };
  const others = Array.from({ length: friends - 1 }, (_, j) => {
    const side = j % 2 ? -1 : 1;
    return { friend: FRIENDS[j + 1]!, x: W / 2 + side * (92 + 40 * Math.floor(j / 2)) * (W / 393), feet: H * 0.93, side: side as -1 | 1 };
  });
  const groundY = H * 0.57;

  // ---- Layers ----
  // The shade drains the colour from what is in `drained`; you, your friends and the light keep theirs.
  const scene = new Container();
  const drained = new Container();
  const back = new Graphics();
  const dim = new Graphics();
  const craterG = new Graphics();
  const shadeG = new Graphics();
  const ringG = new Graphics();
  const handsG = new Container();
  drained.addChild(back, dim, craterG, shadeG, ringG, handsG);
  const auraG = new Graphics();
  const rocksG = new Graphics();
  const crewG = new Container();
  const beamG = new Graphics();
  const ballG = new Graphics();
  const fragG = new Graphics();
  const smokeG = new Graphics();
  const bitsG = new Graphics();
  const domeG = new Graphics();
  scene.addChild(drained, auraG, rocksG, beamG, crewG, ballG, fragG, smokeG, bitsG, domeG);
  const impact = createImpact({ host, scene, W, H, sound });
  const whiteG = new Graphics();
  const words = new Container();
  const hud = new Container();
  // Words and the HUD stay over the impact frames, readable through a freeze.
  stage.addChild(scene, impact.layer, whiteG, words, hud);
  const drain = new ColorMatrixFilter();
  drained.filters = [drain];

  // A park at dusk strung with lights: the colour the shade takes away.
  // Drawn past every edge, so the camera's shake never shows the page behind.
  back.rect(-40, -40, W + 80, H + 80).fill(0x2a1846);
  back.rect(-40, H * 0.45, W + 80, H * 0.55 + 40).fill(0x3b2160);
  back.circle(W * 0.82, H * 0.12, 26).fill(0xffd88a);
  for (let i = 0; i < 4; i++) back.ellipse(W * (0.12 + i * 0.26), H * 0.46, W * 0.2, H * 0.07).fill(0x1f5a46);
  back.rect(-40, H * 0.82, W + 80, H * 0.18 + 40).fill(0x22163a);
  // Two strings of party lights sagging across the sky.
  const lights: { x: number; y: number; c: number }[] = [];
  for (let row = 0; row < 2; row++) {
    const y = H * (0.07 + row * 0.08);
    const sag = 34;
    back.moveTo(0, y).quadraticCurveTo(W / 2, y + sag * 2, W, y).stroke({ width: 1.5, color: 0x5a4a6a });
    for (let i = 1; i < 10; i++) {
      const u = i / 10;
      const c = CONFETTI[(i + row) % 5]!;
      lights.push({ x: u * W, y: y + sag * 4 * u * (1 - u), c });
      back.circle(u * W, y + sag * 4 * u * (1 - u), 4).fill(c);
    }
  }

  // ---- HUD: team, meter, prompt ----
  const teamText = new Text({
    text: `${friends} FRIEND${friends === 1 ? '' : 'S'} · ONE PER HANG-OUT THIS WEEK`,
    style: { fontFamily: HEAVY, fontSize: 11, fontStyle: 'italic', fill: 0xffd6e8, fontWeight: '900', letterSpacing: 0.5 },
  });
  teamText.anchor.set(0.5, 0);
  teamText.position.set(W / 2, Math.max(14, H * 0.03));
  const meterG = new Graphics();
  const meterLabel = bigText('ENERGY', 13, 0xffffff, 0x000000, 3);
  meterLabel.anchor.set(0.5, 1);
  meterLabel.position.set(W / 2, meterBox.y - 4);
  const prompt = bigText('TAP AS A HAND HITS THE RING', Math.min(W * 0.05, 19), 0xffffff, 0x000000, 4);
  prompt.position.set(W / 2, ring.y + ring.r + 34);
  hud.addChild(teamText, meterG, meterLabel, prompt);

  // ---- State ----
  let phase: Phase = 'play';
  let phaseAt = 0;
  let world = 0;
  let meter = 0;
  let shownMeter = 0;
  let hits = 0;
  let perfects = 0;
  let misses = 0;
  let waves = 0;
  let lastGrade: Grade | '' = '';
  let nextArrive = TRAVEL_S + 0.4;
  let handCount = 0;
  let ringPulse = 0;
  /** 0 standing at the bottom, 1 stepped forward with hands cupped. */
  let forward = 0;
  let readyAt = 0;
  let holdAt = 0;
  let charge = 0;
  /** The ball's size as drawn: it grows with the charge and fades when let go too soon. */
  let ball = 0;
  let fullCalled = false;
  let hum: Loop | null = null;
  let push = 0;
  /** World seconds since the shade blew apart, once it has. */
  let burstAt = -1;
  let burstPending = false;
  let whiteout = 0;
  let crater = 0;
  let boltsAt = -1;
  let bolts: number[][] = [];
  const hands: { hand: Hand; view: Graphics }[] = [];
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const fragments: Fragment[] = [];
  const rocks: Rock[] = [];
  const motes: Mote[] = [];
  const smoke: { x: number; y: number; vx: number; vy: number; r: number; t: number; life: number }[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number }[] = [];
  let stopped = false;

  const setPhase = (p: Phase) => {
    phase = p;
    phaseAt = world;
  };

  const nearestComing = () => {
    let best: Hand | null = null;
    for (const { hand } of hands) if (hand.state === 'coming' && (!best || Math.abs(hand.arrive - world) < Math.abs(best.arrive - world))) best = hand;
    return best;
  };

  const saturation = () => (phase === 'play' ? lerp(MIN_SAT, 1, shownMeter) : 1);

  /** Where the shade's centre is now: home, bobbing, or driven back by the beam. */
  const shadeAt = () => ({ x: shadeHome.x + (Math.random() - 0.5) * 6 * push, y: shadeHome.y - PUSH_PX * push });
  const shadeSize = () => shadeScale * (1 - 0.18 * push);

  /** Where you (side -1) or your first friend (side 1) stand now, feet first. */
  const pairAt = (side: -1 | 1) => ({ x: W / 2 + side * lerp(pair.restX, pair.upX, forward), feet: lerp(pair.restFeet, pair.upFeet, forward) });
  /** The ball of light sits where the two of you cup your hands. */
  const ballAt = () => ({ x: W / 2, y: pairAt(-1).feet - 60 * fs });

  const report = () => {
    const coming = nearestComing();
    const next = coming ? coming.arrive : phase === 'play' ? nextArrive : null;
    host.dataset.state = phase;
    host.dataset.friends = String(friends);
    host.dataset.meter = meter.toFixed(3);
    host.dataset.hits = String(hits);
    host.dataset.perfects = String(perfects);
    host.dataset.misses = String(misses);
    host.dataset.blasts = String(waves);
    host.dataset.grade = lastGrade;
    host.dataset.ringX = String(Math.round(ring.x));
    host.dataset.ringY = String(Math.round(ring.y));
    host.dataset.saturation = saturation().toFixed(2);
    host.dataset.prompt = prompt.visible ? prompt.text : '';
    host.dataset.charge = charge.toFixed(2);
    host.dataset.push = push.toFixed(2);
    host.dataset.fragments = String(fragments.length);
    host.dataset.whiteout = whiteout > 0.5 ? '1' : '';
    host.dataset.crater = crater > 0.5 ? '1' : '';
    // Milliseconds of world time until the nearest hand reaches the ring, set off or not; empty outside play.
    host.dataset.nextArriveMs = next === null ? '' : String(Math.round((next - world) * 1000));
  };

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, life: number, family = HEAVY, popScale = 1.6, shake = 0) => {
    const t = bigText(text, size, fill, stroke, size * 0.14, family);
    t.scale.set(Math.min(1, (W * 0.94) / t.width));
    const view = new Container();
    view.addChild(t);
    view.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    view.rotation = (Math.random() - 0.5) * 0.2;
    words.addChild(view);
    floaters.push({ view, age: 0, life, pop: popScale, shake });
  };

  const burst = (x: number, y: number, n: number, speed: number, sparksOnly: boolean, colours = CONFETTI) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const spark = sparksOnly || i % 4 === 0;
      bits.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - (spark ? 0 : speed * 0.3),
        spin: (Math.random() - 0.5) * 18,
        w: spark ? 3 : 6 + Math.random() * 6,
        h: spark ? 3 : 4 + Math.random() * 3,
        c: spark ? 0xffffff : colours[i % colours.length]!,
        t: 0,
        life: spark ? 0.45 : 1.6 + Math.random() * 0.8,
      });
    }
  };

  const setPrompt = (text: string) => {
    prompt.text = text;
    prompt.visible = text !== '';
  };

  // ---- The meter fills: the hands stop and the two of you get ready ----
  const getReady = () => {
    setPhase('ready');
    readyAt = world;
    // Hands still on their way leave the ring clear.
    for (const { hand } of hands) if (hand.state === 'coming') hand.state = 'missed';
    setPrompt('HOLD TO CHARGE');
    prompt.position.set(W / 2, ring.y);
    pop('FULL ENERGY', W / 2, ring.y - 50, Math.min(W * 0.09, 34), LIGHT, 0x0a2a4a, 1.4, HEAVY, 1.8);
    sound.layer([
      { cue: 'power-up', at: 0 },
      { cue: 'whoosh', at: 120 },
    ]);
  };

  const startCharge = () => {
    setPhase('charging');
    holdAt = world;
    charge = 0;
    fullCalled = false;
    setPrompt('');
    hum?.stop();
    hum = sound.hum();
    sound.layer([{ cue: 'charge', at: 0 }]);
  };

  const release = () => {
    hum?.stop();
    hum = null;
    if (firesOnRelease(world - holdAt)) {
      fire();
      return;
    }
    // Let go too soon, or a short tap: the ball fades and nothing fires.
    setPhase('ready');
    charge = 0;
    setPrompt('HOLD TO CHARGE');
    pop('KEEP HOLDING', W / 2, ring.y - 46, Math.min(W * 0.06, 22), 0xffffff, 0x000000, 0.9, HEAVY, 1.3);
    sound.layer([{ cue: 'whiff', at: 0 }]);
    for (const r of rocks) r.flung = true;
  };

  const fire = () => {
    setPhase('wave');
    waves++;
    setPrompt('');
    pop('TWIN WAVE', W / 2, H * 0.47, Math.min(W * 0.13, 50), LIGHT, 0x0a2a4a, 1.8, HEAVY, 2.2);
    sound.layer([
      { cue: 'swoosh', at: 0 },
      { cue: 'beam', at: 0 },
      { cue: 'lightning', at: 0 },
      { cue: 'crack', at: REACH_S * 1000 },
      { cue: 'rumble', at: REACH_S * 1000 },
      { cue: 'rumble', at: REACH_S * 1000 + 750 },
    ]);
    // Everything lifted round you is blown back by the beam.
    for (const r of rocks) {
      r.flung = true;
      r.vx = (r.x - W / 2) * 3 + (Math.random() - 0.5) * 200;
      r.vy = -400 - Math.random() * 400;
    }
  };

  /** The shade as the Twin Wave's impact frames show it: its body cracking with light, and the beam. */
  const shadeInk = (g: Graphics, colour: number) => {
    const body = colour === 0x000000 ? 0xffffff : 0x000000;
    const frame = impact.clock.frame(performance.now());
    const b = ballAt();
    const s = shadeAt();
    g.moveTo(b.x, b.y).lineTo(s.x, s.y + 60 * shadeSize()).stroke({ width: 46 * fs + 8, color: colour, cap: 'round' });
    drawShadeCracking(g, s.x, s.y, shadeSize(), colour, body, clamp((frame + 1) / TWIN_WAVE_HIT.looks.length));
  };

  const breakThrough = () => {
    setPhase('burst');
    const s = shadeAt();
    impact.hit(TWIN_WAVE_HIT, { at: { x: s.x, y: s.y }, silhouette: shadeInk, tint: LIGHT });
    burstPending = true;
  };

  /** The shade blows apart, once the freeze lets go. */
  const blowApart = () => {
    burstPending = false;
    burstAt = world;
    const s = shadeAt();
    const k = shadeSize();
    whiteout = 1;
    crater = 1;
    for (let i = 0; i < FRAGMENTS; i++) {
      // A point inside the shade's body, flung straight out from its middle.
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      const hx = Math.cos(a) * 90 * r * k;
      const hy = (Math.sin(a) * 130 * r - 10) * k;
      const v = 500 + Math.random() * 1300;
      const dir = Math.atan2(hy, hx) + (Math.random() - 0.5) * 0.6;
      const size = (8 + Math.random() * 18) * Math.max(0.7, k);
      const pts: number[] = [];
      const corners = 3 + Math.floor(Math.random() * 3);
      for (let c = 0; c < corners; c++) {
        const ca = (c / corners) * Math.PI * 2 + Math.random() * 0.8;
        pts.push(Math.cos(ca) * size * (0.5 + Math.random() * 0.6), Math.sin(ca) * size * (0.5 + Math.random() * 0.6));
      }
      fragments.push({ x: s.x + hx, y: s.y + hy, vx: Math.cos(dir) * v, vy: Math.sin(dir) * v, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 16, pts, homeX: hx, homeY: hy, fromX: 0, fromY: 0, fromRot: 0 });
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 60 + Math.random() * 220;
      smoke.push({ x: s.x + Math.cos(a) * 30, y: lerp(s.y, groundY, Math.random()), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5 - 30, r: 30 + Math.random() * 40, t: 0, life: 2.2 + Math.random() * 0.8 });
    }
    burst(s.x, s.y, 70, 900, true);
    shockwaves.push({ f: new ShockwaveFilter({ center: { x: s.x, y: s.y }, amplitude: 46, wavelength: 220, speed: 1300, brightness: 1.4, radius: -1, time: 0 }), start: world });
    impact.shake(30);
    pop('ズドォォン', W / 2, s.y + 30, Math.min(W * 0.2, 80), 0xffffff, 0x2a6cff, 2.6, JAPANESE, 2.4, 10);
    sound.layer([
      { cue: 'boom', at: 0 },
      { cue: 'shockwave', at: 0 },
      { cue: 'shatter', at: 60 },
      { cue: 'boom', at: 260 },
    ]);
  };

  const land = (hand: Hand, grade: Grade) => {
    lastGrade = grade;
    hand.resolvedAt = world;
    if (grade === 'miss') {
      hand.state = 'missed';
      misses++;
      meter = stepMeter(meter, grade, friends);
      pop('MISS', ring.x, ring.y - ring.r - 26, Math.min(W * 0.06, 22), 0xb9b4c4, 0x000000, 0.7, HEAVY, 1.2);
      sound.layer([{ cue: 'whiff', at: 0 }]);
      return;
    }
    hand.state = 'hit';
    hits++;
    if (grade === 'perfect') perfects++;
    meter = stepMeter(meter, grade, friends);
    ringPulse = 1;
    impact.shake(grade === 'perfect' ? 7 : 4);
    burst(ring.x, ring.y, grade === 'perfect' ? 22 : 12, 320, grade !== 'perfect');
    pop(grade === 'perfect' ? 'PERFECT' : 'GOOD', ring.x, ring.y - ring.r - 26, Math.min(W * 0.07, 26), grade === 'perfect' ? 0xffcc33 : 0xffffff, 0x000000, 0.7);
    pop('パァン', ring.x + (hand.side < 0 ? 50 : -50), ring.y + ring.r + 4, Math.min(W * 0.08, 30), 0xffffff, PINK, 0.5, JAPANESE, 1.5);
    sound.layer([{ cue: 'clap', at: 0 }]);
    if (phase === 'play') setPrompt('');
    if (isFull(meter)) getReady();
  };

  // ---- Input: a tap anywhere answers the hand nearest the ring; with a full meter, holding anywhere charges ----
  const onDown = () => {
    if (phase === 'ready') {
      startCharge();
      return;
    }
    if (phase !== 'play') return;
    const hand = nearestComing();
    if (!hand) return;
    const offsetMs = (world - hand.arrive) * 1000;
    if (Math.abs(offsetMs) > STRAY_MS) return;
    land(hand, gradeTap(offsetMs));
  };
  const onUp = () => {
    if (phase === 'charging') release();
  };
  host.addEventListener('pointerdown', onDown);
  // A finger may slide off the stage before it lifts; its release still counts.
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ---- Drawing helpers ----
  const aura = (g: Graphics, x: number, feet: number, strength: number, t: number, below: number) => {
    if (strength <= 0.02) return;
    // Its spikes reach about 1.3 times its height above the feet; it stays under `below`.
    const h = Math.min(150 * fs * (0.75 + 0.6 * strength), (feet - below) / 1.3);
    const cx = x;
    const cy = feet - h * 0.45;
    for (const [scale, colour, alpha] of [
      [1, 0x4fb8ff, 0.22],
      [0.78, LIGHT, 0.3],
    ] as const) {
      const pts: number[] = [];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const up = Math.max(0, -Math.sin(a));
        // Flickering spikes on the upper half, like a flame-shaped glow with no fire in it.
        const spike = 1 + up * (0.25 + 0.3 * Math.abs(Math.sin(i * 1.7 + t * 11)));
        pts.push(cx + Math.cos(a) * h * 0.36 * scale, cy + Math.sin(a) * h * 0.55 * scale * spike);
      }
      g.poly(pts).fill({ color: colour, alpha: alpha * strength });
    }
  };

  // The others stand behind; you and your first friend in front of them.
  const fighterViews = [...others.map(() => new Graphics()), new Graphics(), new Graphics()];
  crewG.addChild(...fighterViews);
  const fighter = (view: Graphics, f: Friend, x: number, feet: number, scale: number, pose: Pose, toward: -1 | 1, stance: number) => {
    view.clear();
    drawFighter(view, f, pose, toward, stance);
    view.scale.set(scale);
    view.position.set(x, feet);
  };

  const jagged = (x: number, y: number, a: number, len: number) => {
    const pts = [x, y];
    for (let i = 1; i <= 5; i++) {
      const r = (len * i) / 5;
      const off = (Math.random() - 0.5) * len * 0.35;
      pts.push(x + Math.cos(a) * r - Math.sin(a) * off, y + Math.sin(a) * r + Math.cos(a) * off);
    }
    return pts;
  };

  const strokePath = (g: Graphics, pts: number[], width: number, colour: number, alpha = 1) => {
    g.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
    g.stroke({ width, color: colour, alpha, cap: 'round', join: 'round' });
  };

  // ---- Frame ----
  let raf = 0;
  const frame = () => {
    const f = impact.update(performance.now());
    const dt = Math.min(0.05, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    world += dt;
    if (burstPending && !impact.frozen()) blowApart();
    const filters: Filter[] = [];

    // ---- Hands set off so that one reaches the ring every HAND_EVERY_S while in play ----
    if (phase === 'play') {
      while (world >= nextArrive - TRAVEL_S) {
        const hand: Hand = { side: handCount % 2 ? 1 : -1, friend: handCount % friends, arrive: nextArrive, state: 'coming', resolvedAt: 0 };
        handCount++;
        nextArrive += HAND_EVERY_S;
        const view = new Graphics();
        handsG.addChild(view);
        hands.push({ hand, view });
      }
    }
    for (let i = hands.length - 1; i >= 0; i--) {
      const { hand, view } = hands[i]!;
      // A hand left past the ring is a missed high-five.
      if (hand.state === 'coming' && (world - hand.arrive) * 1000 > GOOD_MS) {
        hand.state = 'missed';
        hand.resolvedAt = world;
        misses++;
        lastGrade = 'miss';
        meter = stepMeter(meter, 'miss', friends);
      }
      const travel = W / 2 + 60;
      let x: number;
      let alpha = 1;
      let grey = 0;
      if (hand.state === 'coming') x = ring.x + hand.side * travel * Math.max(0, (hand.arrive - world) / TRAVEL_S);
      else if (hand.state === 'hit') {
        // Slapped: it springs back the way it came.
        const k = world - hand.resolvedAt;
        x = ring.x + hand.side * (easeOut(clamp(k / 0.4)) * travel);
        alpha = 1 - clamp((k - 0.2) / 0.2);
      } else {
        // Missed: it greys out, droops and fades past the ring.
        const k = world - hand.resolvedAt;
        x = ring.x - hand.side * k * 40;
        grey = clamp(k / 0.2);
        alpha = 1 - clamp(k / 0.5);
      }
      if (alpha <= 0) {
        view.destroy();
        hands.splice(i, 1);
        continue;
      }
      view.clear();
      drawHand(view, FRIENDS[hand.friend]!, grey);
      view.scale.set(-hand.side * handScale, handScale);
      const droop = hand.state === 'missed' ? (world - hand.resolvedAt) * 60 : 0;
      view.position.set(x, ring.y + droop);
      view.alpha = alpha;
    }

    // ---- Phases ----
    if (phase === 'ready') forward = easeOut(clamp((world - readyAt) / STEP_S));
    if (phase === 'charging') {
      charge = chargeAt(world - holdAt);
      hum?.set(charge);
      // The ground shakes harder the fuller the ball.
      impact.shake(1.5 + 9 * charge);
      if (isFull(charge) && !fullCalled) {
        fullCalled = true;
        setPrompt('LET GO!');
        sound.layer([{ cue: 'lightning', at: 0 }]);
      }
    }
    if (phase === 'wave') {
      const k = world - phaseAt;
      // Once the beam lands the shade braces and is driven back, until it breaks.
      const brace = clamp((k - REACH_S) / BRACE_S);
      push = easeOut(brace);
      if (k >= REACH_S) impact.shake(10 + 8 * brace);
      if (k >= REACH_S && k - dt < REACH_S) pop('ドドドドド', W / 2, H * 0.11, Math.min(W * 0.1, 40), 0xffffff, 0x3a1466, 1.5, JAPANESE, 1.5, 4);
      if (k >= REACH_S + BRACE_S) breakThrough();
    }
    if (phase === 'burst' && burstAt >= 0 && world - burstAt >= REFORM_AFTER_S) {
      setPhase('reform');
      for (const fr of fragments) {
        fr.fromX = fr.x;
        fr.fromY = fr.y;
        fr.fromRot = fr.rot;
      }
    }
    if (phase === 'reform') {
      const p = clamp((world - phaseAt) / REFORM_S);
      forward = 1 - easeOut(p);
      crater = 1 - p;
      if (p >= 1) {
        setPhase('play');
        fragments.length = 0;
        push = 0;
        burstAt = -1;
        meter = 0;
        charge = 0;
        forward = 0;
        crater = 0;
        nextArrive = world + TRAVEL_S + 0.3;
        setPrompt('');
        prompt.position.set(W / 2, ring.y + ring.r + 34);
        pop('AGAIN', W / 2, shadeHome.y + 150 * shadeScale, Math.min(W * 0.07, 28), 0xffffff, 0x000000, 1, HEAVY, 1.4);
      }
    }

    // The ball grows with the charge, fades when let go too soon, and pours into the beam.
    const ballTarget = phase === 'charging' ? charge : phase === 'wave' ? 0.85 : 0;
    ball += (ballTarget - ball) * Math.min(1, dt * (phase === 'charging' ? 30 : 8));

    // ---- The sky darkens as the charge builds and through the clash ----
    const gloom = phase === 'charging' ? 0.45 * charge : phase === 'wave' ? 0.55 : phase === 'burst' && burstAt < 0 ? 0.55 : 0;
    dim.clear();
    if (gloom > 0) dim.rect(-40, -40, W + 80, H + 80).fill({ color: 0x05030c, alpha: gloom });

    // ---- The crater the blast leaves, under the smoke ----
    craterG.clear();
    if (crater > 0) {
      const cw = W * 0.34;
      craterG.ellipse(W / 2, groundY, cw * 1.12, cw * 0.2).fill({ color: 0x6d5a86, alpha: crater });
      craterG.ellipse(W / 2, groundY + 3, cw, cw * 0.16).fill({ color: 0x120a1c, alpha: crater });
      craterG.ellipse(W / 2, groundY + 6, cw * 0.6, cw * 0.08).fill({ color: 0x050208, alpha: crater });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        craterG.circle(W / 2 + Math.cos(a) * cw * 1.15, groundY + Math.sin(a) * cw * 0.22, 3 + (i % 3) * 2).fill({ color: 0x4a3c5c, alpha: crater });
      }
    }

    // ---- The shade: floating in play, bracing against the beam, gone once it bursts, gathering as it re-forms ----
    shadeG.clear();
    const shadeShown = phase === 'play' || phase === 'ready' || phase === 'charging' || phase === 'wave' || (phase === 'burst' && burstAt < 0) || phase === 'reform';
    if (shadeShown) {
      const formed = phase === 'reform' ? easeIn(clamp((world - phaseAt - REFORM_S * 0.45) / (REFORM_S * 0.55))) : 1;
      // It shrinks back from clean high-fives and cowers as the charge builds.
      const cower = 1 - 0.12 * shownMeter - 0.06 * charge;
      const s = shadeAt();
      const bob = phase === 'wave' ? 0 : Math.sin(world * 1.6) * 6;
      if (formed > 0.01) {
        drawShade(shadeG, world, formed, phase === 'wave' ? clamp((world - phaseAt) / REACH_S) : 0);
        shadeG.scale.set(shadeSize() * cower);
        shadeG.position.set(s.x, s.y + bob);
      }
    }

    // ---- The centre ring: it pulses on a hit and brightens as the next hand nears ----
    ringPulse = Math.max(0, ringPulse - realDt * 4);
    const near = nearestComing();
    const closing = near ? clamp(1 - Math.abs(near.arrive - world) / 0.5) : 0;
    ringG.clear();
    if (phase === 'play') {
      ringG.circle(ring.x, ring.y, ring.r * (1 + 0.25 * ringPulse)).stroke({ width: 5 + 3 * closing, color: 0xffffff, alpha: 0.55 + 0.45 * closing });
      ringG.circle(ring.x, ring.y, ring.r * 0.35).fill({ color: 0xffffff, alpha: 0.15 + 0.3 * closing });
    }

    // ---- You and your friends, and the aura that grows round the two of you ----
    auraG.clear();
    const auraStrength = phase === 'play' ? shownMeter : 1;
    const pulse = phase === 'charging' ? 1 + 0.3 * charge : 1;
    for (const side of [-1, 1] as const) {
      const at = pairAt(side);
      aura(auraG, at.x, at.feet, Math.min(1.5, auraStrength * pulse), world, meterG.visible ? meterBox.y + meterBox.h + 6 : 0);
    }
    others.forEach((other, j) => fighter(fighterViews[j]!, other.friend, other.x, other.feet, fs * 0.62, 'stand', (other.side * -1) as -1 | 1, 0));
    const pose: Pose =
      phase === 'wave' || (phase === 'burst' && (burstAt < 0 || world - burstAt < 0.5)) ? 'thrust' : (phase === 'ready' || phase === 'charging') && forward > 0.6 ? 'cup' : 'stand';
    for (const [side, who, view] of [
      [-1, YOU, fighterViews[others.length]!],
      [1, FRIENDS[0]!, fighterViews[others.length + 1]!],
    ] as const) {
      const at = pairAt(side);
      fighter(view, who, at.x, at.feet, fs, pose, (-side) as -1 | 1, forward);
    }

    // ---- Rocks lift off the ground as the charge builds, and are blown away by the beam ----
    if (phase === 'charging' && Math.random() < dt * (4 + 22 * charge) && rocks.length < 34) {
      const size = 6 + Math.random() * 11;
      const pts: number[] = [];
      for (let c = 0; c < 6; c++) {
        const a = (c / 6) * Math.PI * 2;
        pts.push(Math.cos(a) * size * (0.6 + Math.random() * 0.5), Math.sin(a) * size * (0.6 + Math.random() * 0.5));
      }
      const ground = H * (0.86 + Math.random() * 0.12);
      rocks.push({ x: Math.random() * W, ground, y: ground, lift: 40 + Math.random() * 140, size, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 2, pts, vx: 0, vy: 0, flung: false });
    }
    rocksG.clear();
    for (let i = rocks.length - 1; i >= 0; i--) {
      const r = rocks[i]!;
      if (r.flung) {
        r.vy += 900 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.rot += r.spin * 4 * dt;
        if (r.y > H + 40 || r.x < -40 || r.x > W + 40) {
          rocks.splice(i, 1);
          continue;
        }
      } else {
        // Rising slowly, wobbling, higher the fuller the charge.
        const target = r.ground - r.lift * (0.3 + 0.7 * charge);
        r.y += (target - r.y) * Math.min(1, dt * 1.5);
        r.rot += r.spin * dt;
      }
      const wob = r.flung ? 0 : Math.sin(world * 7 + r.x) * 2;
      const pts = r.pts.map((v, j) => (j % 2 ? r.y + wob + v * Math.cos(r.rot) + r.pts[j - 1]! * Math.sin(r.rot) : r.x + v * Math.cos(r.rot) - r.pts[j + 1]! * Math.sin(r.rot)));
      rocksG.poly(pts).fill(0x6e6480).stroke({ width: 2, color: 0x2a2236 });
    }

    // ---- Your friends' colours stream into the ball while it charges ----
    const b = ballAt();
    if (phase === 'charging') {
      const sources = others.length ? others.map((ot) => ({ x: ot.x, y: ot.feet - 60 * fs * 0.62, c: ot.friend.sleeve })) : lights;
      for (const src of sources) {
        if (Math.random() < dt * (6 + 30 * charge)) motes.push({ fromX: src.x, fromY: src.y, c: src.c, t: 0, life: 0.45 + Math.random() * 0.2, curve: (Math.random() - 0.5) * 120 });
      }
    }
    ballG.clear();
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]!;
      m.t += dt;
      const p = m.t / m.life;
      if (p >= 1 || phase !== 'charging') {
        motes.splice(i, 1);
        continue;
      }
      const e = easeIn(p);
      const x = lerp(m.fromX, b.x, e) + Math.sin(p * Math.PI) * m.curve;
      const y = lerp(m.fromY, b.y, e) - Math.sin(p * Math.PI) * 40;
      const e2 = easeIn(Math.max(0, p - 0.12));
      const tx = lerp(m.fromX, b.x, e2) + Math.sin(Math.max(0, p - 0.12) * Math.PI) * m.curve;
      const ty = lerp(m.fromY, b.y, e2) - Math.sin(Math.max(0, p - 0.12) * Math.PI) * 40;
      ballG.moveTo(tx, ty).lineTo(x, y).stroke({ width: 4, color: m.c, alpha: 0.9, cap: 'round' });
      ballG.circle(x, y, 3).fill(0xffffff);
    }

    // ---- The ball of blue-white light between your hands ----
    if (ball > 0.01) {
      const tremble = phase === 'charging' && isFull(charge) ? 3.5 : 0;
      const bx = b.x + (Math.random() - 0.5) * 2 * tremble;
      const by = b.y + (Math.random() - 0.5) * 2 * tremble;
      const r = lerp(5, 40, ball) * (fs / 0.62) * (1 + 0.06 * Math.sin(world * 40));
      ballG.circle(bx, by, r * 2.4).fill({ color: 0x2f8bff, alpha: 0.16 });
      ballG.circle(bx, by, r * 1.6).fill({ color: 0x58d0ff, alpha: 0.35 });
      for (let j = 0; j < 10; j++) {
        const a = world * 6 + (j / 10) * Math.PI * 2;
        ballG.moveTo(bx, by).lineTo(bx + Math.cos(a) * r * 2.1, by + Math.sin(a) * r * 2.1).stroke({ width: 2, color: LIGHT, alpha: 0.5 });
      }
      ballG.circle(bx, by, r * 1.1).fill({ color: LIGHT, alpha: 0.9 });
      ballG.circle(bx, by, r * 0.62).fill(0xffffff);
      // Lightning crackles round it, more and longer the fuller it is.
      if (world - boltsAt > 0.06) {
        boltsAt = world;
        bolts = Array.from({ length: Math.floor(1 + 4 * ball) }, () => jagged(bx, by, Math.random() * Math.PI * 2, r + 30 + 90 * ball));
      }
      for (const bolt of bolts) {
        strokePath(ballG, bolt, 5, 0x58d0ff, 0.5);
        strokePath(ballG, bolt, 2, 0xffffff);
      }
    }

    // ---- The Twin Wave: one thick beam from both of you to the shade ----
    beamG.clear();
    const beamOn = phase === 'wave' || (phase === 'burst' && (burstAt < 0 || world - burstAt < 0.5));
    if (beamOn) {
      const s = shadeAt();
      const k = phase === 'wave' ? world - phaseAt : 1;
      const reach = easeOut(clamp(k / REACH_S));
      const fade = phase === 'burst' && burstAt >= 0 ? 1 - (world - burstAt) / 0.5 : 1;
      // The beam's head meets the shade's braced claws.
      const top = lerp(b.y, s.y + 150 * shadeSize(), reach);
      const width = 52 * (fs / 0.62) * fade;
      const steps = 14;
      for (const [w, colour, alpha] of [
        [width * 1.8, 0x2f8bff, 0.3],
        [width * 1.25, 0x58d0ff, 0.65],
        [width * 0.8, LIGHT, 0.95],
        [width * 0.42, 0xffffff, 1],
      ] as const) {
        const left: number[] = [];
        const right: number[] = [];
        for (let j = 0; j <= steps; j++) {
          const u = j / steps;
          const y = lerp(b.y, top, u);
          // The beam swells toward its head and ripples along its length.
          const half = (w / 2) * (0.75 + 0.35 * u) * (1 + 0.08 * Math.sin(world * 50 + j * 1.3));
          left.push(b.x - half, y);
          right.unshift(b.x + half, y);
        }
        beamG.poly([...left, ...right]).fill({ color: colour, alpha });
      }
      // Where it meets the shade, a clash of light, bigger the longer it is held back.
      if (reach >= 1 && fade > 0) {
        const brace = phase === 'wave' ? clamp((k - REACH_S) / BRACE_S) : 1;
        const cr = width * 0.5 * (1 + 0.6 * brace);
        beamG.circle(b.x, top, cr * 1.5).fill({ color: 0x58d0ff, alpha: 0.4 });
        beamG.circle(b.x, top, cr).fill({ color: 0xffffff, alpha: 0.95 });
        for (let j = 0; j < 3; j++) strokePath(beamG, jagged(b.x, top, Math.random() * Math.PI * 2, cr * 2.2), 3, 0xffffff);
        if (phase === 'wave' && Math.random() < 0.6) burst(b.x, top, 2, 600, true);
      }
    }

    // ---- The shade's fragments: flung across the screen, hanging there, then pulled home ----
    fragG.clear();
    if (phase === 'reform') {
      const p = easeIn(clamp((world - phaseAt) / (REFORM_S * 0.75)));
      for (const fr of fragments) {
        fr.x = lerp(fr.fromX, shadeHome.x + fr.homeX, p);
        fr.y = lerp(fr.fromY, shadeHome.y + fr.homeY, p);
        fr.rot = lerp(fr.fromRot, 0, p);
      }
    } else {
      for (const fr of fragments) {
        const drag = Math.exp(-2.2 * dt);
        fr.vx *= drag;
        fr.vy *= drag;
        fr.vy += 30 * dt;
        fr.x += fr.vx * dt;
        fr.y += fr.vy * dt;
        // They stay on screen, rebounding off its edges, so the whole screen is scattered with them.
        if (fr.x < 8 || fr.x > W - 8) fr.vx = -fr.vx * 0.5;
        if (fr.y < 8 || fr.y > H - 8) fr.vy = -fr.vy * 0.5;
        fr.x = clamp(fr.x, 8, W - 8);
        fr.y = clamp(fr.y, 8, H - 8);
        fr.rot += fr.spin * dt;
        fr.spin *= Math.exp(-0.6 * dt);
      }
    }
    const fragAlpha = phase === 'reform' ? 1 - clamp((world - phaseAt - REFORM_S * 0.7) / (REFORM_S * 0.3)) : 1;
    for (const fr of fragments) {
      const c = Math.cos(fr.rot);
      const sn = Math.sin(fr.rot);
      const pts = fr.pts.map((v, j) => (j % 2 ? fr.y + fr.pts[j - 1]! * sn + v * c : fr.x + v * c - fr.pts[j + 1]! * sn));
      fragG.poly(pts).fill({ color: SHADE_DARK, alpha: fragAlpha }).stroke({ width: 2, color: SHADE_EDGE, alpha: fragAlpha });
    }

    // ---- Smoke rolls out and clears to show the crater ----
    smokeG.clear();
    for (let i = smoke.length - 1; i >= 0; i--) {
      const sm = smoke[i]!;
      sm.t += dt;
      if (sm.t >= sm.life) {
        smoke.splice(i, 1);
        continue;
      }
      sm.vx *= Math.exp(-1.5 * dt);
      sm.vy *= Math.exp(-1.5 * dt);
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt - 12 * dt;
      const p = sm.t / sm.life;
      smokeG.circle(sm.x, sm.y, sm.r * (1 + p * 1.4)).fill({ color: 0x8a8296, alpha: 0.55 * (1 - p) });
    }

    // ---- The dome of light swells from the blast, and a ring shockwave races out ----
    domeG.clear();
    if (burstAt >= 0 && phase === 'burst') {
      const k = world - burstAt;
      const s = shadeHome;
      const big = Math.hypot(W, H);
      const dome = easeOut(clamp(k / 0.9));
      const domeFade = 1 - clamp((k - 0.5) / 0.9);
      if (domeFade > 0) {
        const r = dome * big * 0.55;
        domeG.circle(s.x, s.y, r).fill({ color: 0x58d0ff, alpha: 0.35 * domeFade });
        domeG.circle(s.x, s.y, r * 0.8).fill({ color: LIGHT, alpha: 0.55 * domeFade });
        domeG.circle(s.x, s.y, r * 0.55).fill({ color: 0xffffff, alpha: 0.85 * domeFade });
      }
      const ringP = clamp(k / 1.1);
      if (ringP < 1) domeG.circle(s.x, s.y, easeOut(ringP) * big).stroke({ width: lerp(34, 3, ringP), color: 0xffffff, alpha: 1 - ringP });
      whiteout = k < 0.12 ? 1 : 1 - clamp((k - 0.12) / 0.6);
    } else whiteout = 0;
    whiteG.clear();
    if (whiteout > 0) whiteG.rect(-40, -40, W + 80, H + 80).fill({ color: 0xffffff, alpha: whiteout });

    // ---- Confetti flutters down, sparks streak out and fade ----
    bitsG.clear();
    for (let i = bits.length - 1; i >= 0; i--) {
      const bt = bits[i]!;
      bt.t += dt;
      if (bt.t >= bt.life) {
        bits.splice(i, 1);
        continue;
      }
      const paper = bt.w > 3;
      bt.vy += (paper ? 420 : 900) * dt;
      if (paper) {
        bt.vx *= 1 - Math.min(1, dt * 2.2);
        bt.vy = Math.min(bt.vy, 140);
      }
      bt.x += bt.vx * dt + (paper ? Math.sin(bt.t * 6 + bt.spin) * 0.6 : 0);
      bt.y += bt.vy * dt;
      const cw = paper ? Math.max(1, bt.w * Math.abs(Math.cos(bt.spin * bt.t))) : bt.w;
      bitsG.rect(bt.x - cw / 2, bt.y - bt.h / 2, cw, bt.h).fill({ color: bt.c, alpha: Math.min(1, (1 - bt.t / bt.life) * 3) });
    }

    // ---- Floating words, on real time so they read through a freeze ----
    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i]!;
      fl.age += realDt;
      const p = fl.age / fl.life;
      if (p >= 1) {
        fl.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      fl.view.y -= 20 * realDt;
      fl.view.scale.set(p < 0.12 ? lerp(fl.pop, 1, easeOutBack(p / 0.12)) : 1);
      fl.view.pivot.set((Math.random() - 0.5) * fl.shake, (Math.random() - 0.5) * fl.shake);
      fl.view.alpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
    }
    // LET GO! trembles with the full ball.
    if (prompt.visible && prompt.text === 'LET GO!') {
      prompt.scale.set(1.35 + 0.08 * Math.sin(world * 30));
      prompt.pivot.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    } else {
      prompt.scale.set(phase === 'ready' ? 1.2 + 0.05 * Math.sin(world * 6) : 1);
      prompt.pivot.set(0, 0);
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i]!;
      const secs = world - sw.start;
      if (secs >= 1.2) {
        shockwaves.splice(i, 1);
        continue;
      }
      sw.f.time = secs;
      filters.push(sw.f);
    }
    if (f.ink) filters.push(f.ink);
    scene.filters = filters;

    // ---- The meter eases toward its value; the scene's colour follows it ----
    shownMeter += (meter - shownMeter) * Math.min(1, realDt * 10);
    drain.matrix = saturationMatrix(saturation()) as ColorMatrixFilter['matrix'];
    // Once the charge starts, the aura and the ball show the energy; the meter steps aside for them.
    const meterShown = phase === 'play' || phase === 'ready';
    meterG.visible = meterShown;
    meterLabel.visible = meterShown;
    meterG.clear().roundRect(meterBox.x, meterBox.y, meterBox.w, meterBox.h, 7).fill({ color: 0x000000, alpha: 0.55 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
    if (shownMeter > 0.01) {
      const full = isFull(meter);
      meterG.roundRect(meterBox.x, meterBox.y, Math.max(meterBox.h, meterBox.w * shownMeter), meterBox.h, 7).fill(full ? LIGHT : BLUE);
      if (full) meterG.roundRect(meterBox.x - 3, meterBox.y - 3, meterBox.w + 6, meterBox.h + 6, 9).stroke({ width: 3, color: LIGHT, alpha: 0.5 + 0.5 * Math.abs(Math.sin(world * 6)) });
    }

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
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      hum?.stop();
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
