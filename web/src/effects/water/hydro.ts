import { Container, Graphics, MeshPlane, Rectangle, type Filter, type Texture } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { createImpact, FINISHER_HIT, LIGHT_HIT, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import type { Loop, Sound } from '../sound.ts';
import { BELLY, drawBottle, drawHunk, drawPerson, HEAD, HUNK_H, HUNK_W, handsIn, LOOKS, MOUTH, PERSON_H, type HunkPose, type Look, type PersonPose } from './hunk.ts';
import {
  acrossAt,
  angleTo,
  BOTTLE_AT,
  CATCHES_TO_FILL,
  crowdOf,
  fills,
  handsOf,
  JET_S,
  stageOf,
  SURGES,
  sweepAngle,
  swept,
  tossAt,
  tossFromFlick,
  tossOutcome,
  type Point,
  type TossOutcome,
  type Velocity,
} from './rules.ts';
import { drop } from './tidal.ts';

/**
 * Hydro Hunk: a skinny man in board shorts on a sunny beach. Flick the bottle
 * at the bottom up to toss it; if it reaches his raised hands he catches it,
 * chugs it, crumples it and flexes, a little bigger each time. From the third
 * catch people walk in from both sides and cheer, one more a catch. The
 * twelfth fills him: his cheeks balloon, his stomach gurgles, and a Finisher
 * freeze lands as a jet of water bursts from his mouth. He swings his head so
 * the jet sweeps round, knocking each person back on their own with a short
 * freeze and an impact frame, and tearing the sand up patch by patch. Then he
 * shrinks back, coughs, gives a thumbs up, the crowd wanders off dazed, and it
 * starts again. There is no score and no timer.
 *
 * Every freeze and impact frame comes from the impact kit (impact.ts), whose
 * clock runs on requestAnimationFrame's, so a test that controls the page
 * clock can step it frame by frame. Positions follow the rules' 360 x 700
 * phone units, stretched to the screen.
 */

export interface HydroOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface Hydro {
  stop(): void;
}

/** A person knocked back by the jet: one impact frame on them in a short freeze. */
const KNOCK_HIT: ImpactPreset = { name: 'light', looks: ['black'], frameMs: 80, freezeMs: 130, slowMs: 0, slowRate: 1, punch: 0.05, shake: 10, cue: 'impact-light' };
/** The jet's strongest bursts: two impact frames each, three bursts, six in all. */
const SURGE_HIT: ImpactPreset = { name: 'heavy', looks: ['ink', 'black'], frameMs: 80, freezeMs: 180, slowMs: 0, slowRate: 1, punch: 0.1, shake: 20, cue: 'impact-heavy' };

/** World seconds of each beat. */
const CHUG_S = 1.1;
const FLEX_S = 0.8;
const NEW_BOTTLE_S = 0.45;
const BREW_S = 2.0;
const RECOVER_S = 5.2;
/** Within the recovery: shrinking back, the coughs, the thumbs up, the crowd sitting up and walking off. */
const SHRUNK_AT = 1.2;
const COUGHS_AT = [1.3, 1.75] as const;
const THUMBS_AT = 2.0;
const SIT_UP_AT = 2.3;
const LEAVE_AT = 3.4;

/** The feet of the man, phone units. */
const FEET: Point = { x: 180, y: 430 };
/** Where each newcomer stands, as (distance to his side, foot height), filled left, right, left... */
const SLOTS: readonly (readonly [number, number])[] = [
  [96, 438],
  [128, 452],
  [150, 428],
  [112, 478],
  [150, 490],
];
/** The patches of sand the jet tears up, by angle from his mouth. */
const SAND_PATCHES = 14;

const PAD = 14;
const COLS = 16;
const ROWS = 26;

type Phase = 'ready' | 'flying' | 'chug' | 'flex' | 'brew' | 'jet' | 'recover';

interface Person {
  look: Look;
  pose: PersonPose;
  view: Container;
  g: Graphics;
  /** Phone units: where they stand now, and where they are walking to. */
  x: number;
  y: number;
  slot: number;
  side: -1 | 1;
  state: 'walk' | 'watch' | 'flying' | 'down' | 'dazed' | 'leave';
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  ground: number;
  t: number;
  heartIn: number;
  flashIn: number;
  knocked: boolean;
}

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
  floor: number | null;
  grow: number;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

/** A spring pulled back to 0, for the flex pump and the coughs. */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private k: number,
    private c: number,
  ) {}
  kick(x: number) {
    this.x = x;
    this.v = 0;
  }
  step(dt: number) {
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      this.v += (-this.k * this.x - this.c * this.v) * h;
      this.x += this.v * h;
      left -= h;
    }
  }
}

export async function startHydro(o: HydroOptions): Promise<Hydro> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const sx = W / 360;
  const sy = H / 700;
  const X = (x: number) => x * sx;
  const Y = (y: number) => y * sy;
  const k = sy;

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.alpha = 1;
  stage.position.set(0, 0);

  const scene = new Container();
  const back = new Container();
  const marks = new Graphics();
  const actors = new Container();
  actors.sortableChildren = true;
  const fx = new Container();
  const jetG = new Graphics();
  const bottleG = new Graphics();
  const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
  flash.alpha = 0;
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, marks, actors, jetG, fx, bottleG);
  const impact = createImpact({ host, scene, W, H, sound });
  // Words and the HUD stay over the impact frames, readable through a freeze.
  stage.addChild(scene, impact.layer, flash, words, hud);

  // ---- The beach: sky, sun, sea, sand, towels and an umbrella. ----
  const seaTop = Y(178);
  const sandTop = Y(252);
  back.addChild(
    verticalGradient(W, H, [
      [0, '#3fb4ff'],
      [0.25, '#9fe0ff'],
      [0.254, '#1f9be0'],
      [0.36, '#53c6ef'],
      [0.361, '#f6dfa6'],
      [1, '#eac27c'],
    ]),
  );
  const decor = new Graphics();
  // The sun with rays.
  const sun = { x: X(306), y: Y(128) };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    decor.poly([sun.x + Math.cos(a - 0.09) * 34 * k, sun.y + Math.sin(a - 0.09) * 34 * k, sun.x + Math.cos(a) * 58 * k, sun.y + Math.sin(a) * 58 * k, sun.x + Math.cos(a + 0.09) * 34 * k, sun.y + Math.sin(a + 0.09) * 34 * k]).fill({ color: 0xfff3a0, alpha: 0.8 });
  }
  decor.circle(sun.x, sun.y, 28 * k).fill(0xffe14d).stroke({ width: 3, color: 0xffc21a });
  // Clouds.
  for (const [cx, cy, s] of [
    [60, 112, 1],
    [200, 140, 0.7],
  ] as const) {
    for (const [dx, dy, r] of [
      [0, 0, 18],
      [20, -8, 22],
      [42, 0, 17],
    ] as const) decor.circle(X(cx + dx * s), Y(cy + dy * s), r * s * k).fill(0xffffff);
  }
  // Waves on the sea and the wet edge of the sand.
  for (let i = 0; i < 8; i++) {
    const y = lerp(seaTop + 8 * k, sandTop - 8 * k, i / 7);
    const x = ((i * 97) % 300) * sx;
    decor.moveTo(x, y).quadraticCurveTo(x + 12 * k, y - 5 * k, x + 24 * k, y).stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
  }
  decor.rect(0, sandTop - 3 * k, W, 6 * k).fill({ color: 0xffffff, alpha: 0.55 });
  // Sand speckles.
  for (let i = 0; i < 70; i++) {
    decor.circle(Math.random() * W, lerp(sandTop + 6, H, Math.random()), (1 + Math.random() * 1.6) * k).fill({ color: 0xc99a52, alpha: 0.5 });
  }
  // Towels.
  const towel = (x: number, y: number, w: number, h: number, a: number, b: number) => {
    for (let i = 0; i < 5; i++) decor.rect(X(x) + (i * X(w)) / 5, Y(y), X(w) / 5, Y(h)).fill(i % 2 ? a : b);
  };
  towel(14, 300, 64, 30, 0xff7aa2, 0xffffff);
  towel(286, 316, 62, 28, 0x48b5ff, 0xfff1a8);
  // An umbrella.
  const ux = X(44);
  const uy = Y(266);
  decor.moveTo(ux, uy).lineTo(ux + 6 * k, uy + 70 * k).stroke({ width: 3, color: 0x7a5230 });
  for (let i = 0; i < 4; i++) {
    const a0 = Math.PI + (i / 4) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 4) * Math.PI;
    decor.poly([ux, uy, ux + Math.cos(a0) * 42 * k, uy + Math.sin(a0) * 22 * k + 6 * k, ux + Math.cos(a1) * 42 * k, uy + Math.sin(a1) * 22 * k + 6 * k]).fill(i % 2 ? 0xffffff : 0xff4d4d);
  }
  back.addChild(decor);

  // ---- The man on a bending mesh ----
  const textures = new Map<string, Texture>();
  const textureOf = (stageIdx: number, pose: HunkPose) => {
    const key = `${stageIdx}:${pose}`;
    let t = textures.get(key);
    if (!t) {
      const g = new Graphics();
      drawHunk(g, stageIdx / 3, pose);
      t = app.renderer.generateTexture({ target: g, frame: new Rectangle(-PAD, -PAD, HUNK_W + PAD * 2, HUNK_H + PAD * 2), resolution: 2 });
      g.destroy();
      textures.set(key, t);
    }
    return t;
  };
  // Baked before play starts, so no catch stutters while one bakes.
  for (let s = 0; s < 4; s++) for (const p of ['ready', 'chug', 'flex'] as const) textureOf(s, p);
  for (const p of ['cheeks', 'blast'] as const) textureOf(3, p);
  textureOf(0, 'thumbs');

  const hunk = new Container();
  const shadow = new Graphics().ellipse(0, 0, 70, 12).fill({ color: 0x7a5426, alpha: 0.35 });
  const mesh = new MeshPlane({ texture: textureOf(0, 'ready'), verticesX: COLS, verticesY: ROWS });
  mesh.autoResize = false;
  mesh.position.set(-HUNK_W / 2 - PAD, -HUNK_H - PAD);
  hunk.addChild(mesh);
  const base = Float32Array.from(mesh.geometry.positions);
  const shadowHolder = new Container();
  shadowHolder.addChild(shadow);
  shadowHolder.zIndex = Y(FEET.y) - 1;
  hunk.zIndex = Y(FEET.y);
  actors.addChild(shadowHolder, hunk);
  hunk.position.set(X(FEET.x), Y(FEET.y));
  shadowHolder.position.set(X(FEET.x), Y(FEET.y));

  // ---- HUD: title, twelve bottle pips, the hint ----
  const title = bigText('HYDRO HUNK', Math.min(W * 0.06, 24), 0xffffff, 0x0a3d91, 5);
  title.anchor.set(0, 0.5);
  title.position.set(16, 30);
  const pips = new Graphics();
  const hint = bigText('FLICK UP TO TOSS', Math.min(W * 0.05, 20), 0xffffff, 0x0a3d91, 5);
  hint.position.set(W / 2, Y(570));
  hud.addChild(title, pips, hint);

  const drawPips = (filled: number) => {
    pips.clear();
    const size = Math.min(W / 16, 22);
    for (let i = 0; i < CATCHES_TO_FILL; i++) {
      const x = 16 + i * (size + 3) + size / 2;
      const y = 62;
      // A drunk bottle is solid deep blue with a cap; one still to go is a pale outline.
      if (i < filled) {
        pips.roundRect(x - size * 0.28, y - size * 0.4, size * 0.56, size * 0.9, 3).fill(0x0d5fc2).stroke({ width: 2, color: 0xffffff });
        pips.rect(x - size * 0.14, y - size * 0.55, size * 0.28, size * 0.16).fill(0xffffff);
      } else {
        pips.roundRect(x - size * 0.28, y - size * 0.4, size * 0.56, size * 0.9, 3).fill({ color: 0xffffff, alpha: 0.35 }).stroke({ width: 2, color: 0x0a3d91 });
      }
    }
  };

  // ---- State ----
  let phase: Phase = 'ready';
  let phaseT = 0;
  let catches = 0;
  let misses = 0;
  let tosses = 0;
  let rounds = 0;
  let knocked = 0;
  let torn = 0;
  let surges = 0;
  let world = 0;
  /** Size shown, in stages: catches / 3 eased in, and back to 0 after the jet. */
  let grow = 0;
  let growTarget = 0;
  let pose: HunkPose = 'ready';
  let shownKey = '';
  let cheeks = 0;
  let gurgle = 0;
  let headTurn = 0;
  let bottleIn = 0;
  let bottle: { v: Velocity; out: TossOutcome; t: number; rot: number } | null = null;
  let held: { crumple: number; water: number } | null = null;
  let jetAngle = sweepAngle(0);
  let jetT = 0;
  let hiss: Loop | null = null;
  let flashFade = 0;
  let surgePulse = 0;
  let stopped = false;
  const pump = new Spring(120, 7);
  const cough = new Spring(260, 9);
  const people: Person[] = [];
  const knockQueue: Person[] = [];
  const knockedSet = new Set<number>();
  const sand: { angle: number; x: number; y: number }[] = [];
  const tornSet = new Set<number>();
  const surgeDone = new Set<number>();
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number }[] = [];
  const knockOrder: number[] = [];

  /** His scale, phone units per drawing unit, for a size of `g` stages. */
  const scaleOf = (g: number) => (236 + 14 * g) / 320;
  const stageNow = () => Math.min(3, Math.floor(grow + 1e-6));
  /** A drawing point of the man, in phone units, at his size now. */
  const hunkPoint = (p: Point): Point => {
    const s = scaleOf(grow);
    return { x: FEET.x + (p.x - HUNK_W / 2) * s, y: FEET.y - (HUNK_H - p.y) * s };
  };
  const toScreen = (p: Point): Point => ({ x: X(p.x), y: Y(p.y) });

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    // The pop-in starts larger than the word; capped so even that first frame, which a freeze holds, stays inside the screen.
    const pop = Math.min(opts.pop ?? 1.8, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -30, pop });
  };

  const spawn = (x: number, y: number, n: number, s: { a?: number; spread?: number; v0: number; v1: number; colours: number[]; r0: number; r1: number; gravity: number; life: number; shape: 'drop' | 'chunk' | 'heart' | 'puff' | 'star'; floor?: number; grow?: number }) => {
    for (let i = 0; i < n; i++) {
      const a = s.a === undefined ? -Math.PI * Math.random() : s.a + (Math.random() - 0.5) * 2 * (s.spread ?? 0.5);
      const v = lerp(s.v0, s.v1, Math.random()) * k;
      const r = lerp(s.r0, s.r1, Math.random()) * k;
      const colour = s.colours[i % s.colours.length]!;
      const g = new Graphics();
      if (s.shape === 'drop') drop(g, 0, 0, r);
      else if (s.shape === 'chunk') g.poly([-r, -r * 0.5, r * 0.7, -r, r, r * 0.6, -r * 0.3, r]);
      else if (s.shape === 'heart') g.moveTo(0, r).bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.6, -r * 1.4, 0, -r * 0.5).bezierCurveTo(r * 0.6, -r * 1.4, r * 1.6, -r * 0.2, 0, r);
      else if (s.shape === 'star') g.poly([0, -r * 2, r * 0.4, -r * 0.4, r * 2, 0, r * 0.4, r * 0.4, 0, r * 2, -r * 0.4, r * 0.4, -r * 2, 0, -r * 0.4, -r * 0.4]);
      else g.circle(0, 0, r);
      g.fill(colour);
      if (s.shape === 'chunk') g.stroke({ width: 1.2, color: 0x9a6a2c });
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: s.gravity * k, life: s.life * (0.7 + Math.random() * 0.6), age: 0, spin: s.shape === 'drop' ? 0 : (Math.random() - 0.5) * 10, floor: s.floor ?? null, grow: s.grow ?? 0 });
    }
  };

  const shockwave = (x: number, y: number, big: boolean) => {
    const f = new ShockwaveFilter({ center: { x, y }, amplitude: big ? 40 : 22, wavelength: big ? 200 : 120, speed: big ? 1300 : 800, brightness: 1.2, radius: -1, time: 0 });
    shockwaves.push({ f, start: world, ms: big ? 0.9 : 0.5 });
  };

  // ---- The crowd ----
  const personScale = (y: number) => (95 / PERSON_H) * (1 + (y - FEET.y) / 500);
  const slotOf = (i: number): Point => {
    const side = i % 2 === 0 ? -1 : 1;
    const [dx, y] = SLOTS[Math.floor(i / 2)]!;
    // They crowd closer the bigger he grows.
    return { x: FEET.x + side * dx * lerp(1.12, 0.94, clamp(grow / 4)), y };
  };
  const chestOf = (p: Person): Point => ({ x: p.x, y: p.y - 60 * personScale(p.y) });
  const redrawPerson = (p: Person, pose: PersonPose) => {
    p.pose = pose;
    p.g.clear();
    drawPerson(p.g, p.look, pose);
  };
  const addPerson = () => {
    const i = people.length;
    const slot = slotOf(i);
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const view = new Container();
    const g = new Graphics();
    view.addChild(g);
    actors.addChild(view);
    const p: Person = { look: LOOKS[i % LOOKS.length]!, pose: 'stand', view, g, x: side < 0 ? -30 : 390, y: slot.y, slot: i, side, state: 'walk', vx: 0, vy: 0, rot: 0, spin: 0, ground: slot.y, t: 0, heartIn: 0.6 + Math.random(), flashIn: 1 + Math.random() * 2, knocked: false };
    redrawPerson(p, 'stand');
    people.push(p);
    sound.layer([{ cue: 'cheer', at: 0 }]);
  };
  const personInk = (p: Person) => (g: Graphics, colour: number) => {
    const s = personScale(p.ground) * k;
    g.save().translateTransform(X(p.x), Y(p.y)).rotateTransform(p.rot).scaleTransform(s, s);
    drawPerson(g, p.look, p.pose, colour);
    g.restore();
  };
  const hunkInk = (jet: boolean) => (g: Graphics, colour: number) => {
    const s = scaleOf(grow) * k;
    g.save().translateTransform(X(FEET.x), Y(FEET.y)).scaleTransform(s, s).translateTransform(-HUNK_W / 2, -HUNK_H);
    drawHunk(g, stageNow() / 3, pose, colour);
    g.restore();
    if (jet) drawJet(g, colour, 1.4);
  };

  const knock = (p: Person) => {
    const mouth = hunkPoint(MOUTH);
    const dx = p.x - mouth.x;
    const dy = p.y - mouth.y;
    const len = Math.hypot(dx, dy) || 1;
    p.state = 'flying';
    p.knocked = true;
    p.vx = (dx / len) * 520 + Math.sign(dx) * 80;
    p.vy = -440;
    p.spin = Math.sign(dx || 1) * 11;
    p.ground = p.y + 12;
    redrawPerson(p, 'stand');
    knocked++;
    knockOrder.push(p.slot);
    const c = toScreen(chestOf(p));
    spawn(c.x, c.y, 26, { v0: 160, v1: 520, colours: [0xffffff, 0xbfeaff, 0x7fd4ff], r0: 2, r1: 5, gravity: 900, life: 0.8, shape: 'drop' });
    // Four fixed rows, more than a popped word's height apart: people stand at different depths, so a row taken
    // from each one's chest let two words still showing land on each other. Knocks come at most one per freeze
    // and its wait, about 0.15 s, so a row comes round again as its last word fades.
    floatText(['バシャッ', 'ドンッ', 'ザバッ'][knocked % 3]!, Math.min(W * 0.07, 28), 0xffffff, 0x0a3d91, c.x, Y(220 + (knocked % 4) * 48), 0.6, { jp: true, vy: -20, pop: 1.5 });
    sound.layer([{ cue: 'splash', at: 0 }]);
  };

  // ---- The jet ----
  const jetLength = (a: number) => {
    const mouth = hunkPoint(MOUTH);
    const down = (470 - mouth.y) / Math.max(0.05, Math.sin(a));
    const side = 172 / Math.max(0.05, Math.abs(Math.cos(a)));
    return Math.min(down, side, 300);
  };
  const jetTip = (a: number): Point => {
    const mouth = hunkPoint(MOUTH);
    const l = jetLength(a);
    return { x: mouth.x + Math.cos(a) * l, y: mouth.y + Math.sin(a) * l };
  };
  /** The jet as a widening wedge from his mouth, in screen pixels; `colour` draws its silhouette. */
  const drawJet = (g: Graphics, colour?: number, width = 1) => {
    const m = toScreen(hunkPoint(MOUTH));
    const tip = toScreen(jetTip(jetAngle));
    const dx = tip.x - m.x;
    const dy = tip.y - m.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w0 = 6 * k * width;
    const w1 = (26 + 10 * surgePulse) * k * width;
    const wob = Math.sin(world * 70) * 3 * k;
    const quad = (wa: number, wb: number, fill: number | { color: number; alpha: number }) =>
      g.poly([m.x + nx * wa, m.y + ny * wa, tip.x + nx * (wb + wob), tip.y + ny * (wb + wob), tip.x - nx * (wb - wob), tip.y - ny * (wb - wob), m.x - nx * wa, m.y - ny * wa]).fill(fill);
    if (colour !== undefined) {
      quad(w0, w1, colour);
      return;
    }
    quad(w0 * 1.3, w1 * 1.15, { color: 0x7fd4ff, alpha: 0.55 });
    quad(w0, w1 * 0.8, { color: 0xc9f1ff, alpha: 0.85 });
    quad(w0 * 0.4, w1 * 0.3, { color: 0xffffff, alpha: 0.95 });
    // Streaks along the jet.
    for (let i = 0; i < 6; i++) {
      const q = ((world * 6 + i / 6) % 1) * 0.9;
      const off = Math.sin(i * 2.3) * w1 * 0.5 * q;
      g.moveTo(m.x + dx * q + nx * off, m.y + dy * q + ny * off)
        .lineTo(m.x + dx * (q + 0.08) + nx * off, m.y + dy * (q + 0.08) + ny * off)
        .stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
    }
    // Foam where it lands.
    g.circle(tip.x, tip.y, w1 * 1.1).fill({ color: 0xffffff, alpha: 0.6 });
  };

  const placeSand = () => {
    sand.length = 0;
    const mouth = hunkPoint(MOUTH);
    for (let i = 0; i < SAND_PATCHES; i++) {
      const a = lerp(Math.PI * 0.88, Math.PI * 0.12, i / (SAND_PATCHES - 1));
      const l = jetLength(a);
      sand.push({ angle: a, x: mouth.x + Math.cos(a) * l, y: mouth.y + Math.sin(a) * l });
    }
  };

  const tear = (i: number) => {
    const p = sand[i]!;
    torn++;
    const c = toScreen(p);
    // A crater left where the sand was torn up.
    marks.ellipse(c.x, c.y, 22 * k, 8 * k).fill({ color: 0x9c6b2f, alpha: 0.55 });
    marks.ellipse(c.x, c.y - 2 * k, 15 * k, 5 * k).fill({ color: 0x6e4a1f, alpha: 0.5 });
    const away = Math.atan2(c.y - Y(FEET.y), c.x - X(FEET.x));
    spawn(c.x, c.y, 12, { a: away - Math.PI / 4, spread: 0.7, v0: 220, v1: 560, colours: [0xe8c27a, 0xd4a75c, 0xb8863f], r0: 3, r1: 7, gravity: 1400, life: 1.6, shape: 'chunk', floor: c.y + (10 + Math.random() * 30) * k });
    spawn(c.x, c.y, 8, { a: -Math.PI / 2, spread: 0.6, v0: 150, v1: 380, colours: [0xffffff, 0xbfeaff], r0: 2, r1: 4, gravity: 900, life: 0.7, shape: 'drop' });
    sound.layer([{ cue: 'crunch', at: 0 }]);
  };

  // ---- Beats ----
  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
  };

  const newBottle = () => {
    bottleIn = NEW_BOTTLE_S;
  };

  const catchIt = () => {
    catches++;
    bottle = null;
    held = { crumple: 0, water: 1 };
    setPhase('chug');
    const hands = toScreen(hunkPoint(handsIn('ready', stageNow() / 3)[1]));
    spawn(hands.x, hands.y, 10, { v0: 80, v1: 240, colours: [0xffffff, 0xbfeaff], r0: 1.5, r1: 3, gravity: 600, life: 0.5, shape: 'drop' });
    impact.shake(5);
    floatText('ゴクッ ゴクッ', Math.min(W * 0.065, 26), 0xffffff, 0x0a3d91, X(FEET.x) + 110 * k, Y(285), 1.1, { jp: true, vy: -18, pop: 1.3 });
    sound.layer([
      { cue: 'clap', at: 0 },
      { cue: 'glug', at: 250 },
      { cue: 'glug', at: 520 },
      { cue: 'glug', at: 780 },
      { cue: 'crumple', at: 880 },
    ]);
    drawPips(catches);
  };

  const land = () => {
    const out = bottle!.out;
    bottle = null;
    misses++;
    const c = toScreen(out);
    spawn(c.x, c.y, 16, { a: -Math.PI / 2, spread: 1.3, v0: 60, v1: 200, colours: [0xf3d9a0, 0xe0bd7a, 0xffffff], r0: 4, r1: 9, gravity: 200, life: 0.7, shape: 'puff', grow: 1.4 });
    // The missed bottle lies in the sand and fades.
    const g = new Graphics();
    drawBottle(g);
    g.scale.set(1.1 * k);
    fx.addChild(g);
    bits.push({ g, x: c.x, y: c.y, vx: 0, vy: 0, gravity: 0, life: 1.2, age: 0, spin: 0, floor: null, grow: 0 });
    g.rotation = out.x < FEET.x ? -1.3 : 1.3;
    floatText('MISS', Math.min(W * 0.05, 20), 0xffffff, 0x8a5a1c, c.x, c.y - 30 * k, 0.8, { vy: -20, pop: 1.3, rot: 0 });
    sound.layer([{ cue: 'puff', at: 0 }]);
    setPhase('ready');
    newBottle();
  };

  const flex = () => {
    setPhase('flex');
    held = null;
    const before = stageNow();
    growTarget = Math.min(4, catches / 3);
    pump.kick(1);
    flashFade = 1;
    const chest = toScreen(hunkPoint({ x: HUNK_W / 2, y: 170 }));
    spawn(chest.x, chest.y, 14, { a: 0, spread: Math.PI, v0: 200, v1: 460, colours: [0xffffff, 0xfff6a0], r0: 2, r1: 4, gravity: 0, life: 0.5, shape: 'star' });
    const after = Math.min(3, Math.floor(growTarget + 1e-6));
    if (after > before && after <= 3 && !fills(catches)) {
      // His drawing changes: a light hit with his new silhouette, and the size's name.
      grow = growTarget;
      impact.hit(LIGHT_HIT, { at: chest, silhouette: hunkInk(false) });
      floatText(['', 'FIT!', 'BUFF!', 'HUGE!'][after]!, Math.min(W * 0.11, 44), 0xfff3a0, 0xc2410c, W / 2, Y(120), 1.2, { pop: 1.8, rot: -0.08 });
      sound.layer([{ cue: 'power-up', at: 0 }]);
    } else {
      sound.layer([{ cue: 'kira', at: 0 }]);
    }
    while (people.length < crowdOf(catches)) addPerson();
  };

  const startJet = () => {
    setPhase('jet');
    jetT = 0;
    jetAngle = sweepAngle(0);
    pose = 'blast';
    placeSand();
    knockedSet.clear();
    tornSet.clear();
    surgeDone.clear();
    const m = toScreen(hunkPoint(MOUTH));
    impact.hit(FINISHER_HIT, { at: m, silhouette: hunkInk(true), tint: 0x4fc3ff });
    shockwave(m.x, m.y, true);
    hiss = sound.spray();
    hiss.set(1);
    sound.layer([
      { cue: 'surge', at: 0 },
      { cue: 'splash', at: 40 },
      { cue: 'boom', at: 60 },
    ]);
    floatText('ブシャアアアッ', Math.min(W * 0.12, 48), 0xffffff, 0x0a3d91, W / 2, Y(165), 2.6, { jp: true, vy: -6, pop: 1.8, rot: -0.1 });
    host.dataset.jets = String(Number(host.dataset.jets ?? 0) + 1);
  };

  const surge = (i: number) => {
    const tip = toScreen(jetTip(jetAngle));
    if (!impact.hit(SURGE_HIT, { at: tip, silhouette: hunkInk(true) })) return false;
    surgeDone.add(i);
    surges++;
    surgePulse = 1;
    shockwave(tip.x, tip.y, false);
    spawn(tip.x, tip.y, 34, { v0: 220, v1: 700, colours: [0xffffff, 0xbfeaff, 0x7fd4ff], r0: 2, r1: 6, gravity: 1000, life: 1, shape: 'drop' });
    // On the open sand below the crowd, so it never lands on a knock word at the jet's tip.
    floatText('ドバァッ', Math.min(W * 0.1, 40), 0xffffff, 0x0a3d91, X(90 + i * 90), Y(560), 0.9, { jp: true, vy: -16, pop: 1.7 });
    return true;
  };

  const restart = () => {
    for (const p of people) p.view.destroy({ children: true });
    people.length = 0;
    knockQueue.length = 0;
    marks.clear();
    catches = 0;
    grow = 0;
    growTarget = 0;
    pose = 'ready';
    cheeks = 0;
    headTurn = 0;
    rounds++;
    drawPips(0);
    floatText('AGAIN', Math.min(W * 0.07, 28), 0xffffff, 0x0a3d91, W / 2, Y(150), 1.2, { vy: -10, pop: 1.4, rot: 0 });
    setPhase('ready');
    newBottle();
  };

  // ---- Input: a flick tosses the waiting bottle ----
  // Each touch's recent points: a flick's speed is its finger's speed over the last FLICK_WINDOW_MS before it
  // lets go, so a thumb that rests on the bottle before flicking tosses as hard as one that flicks at once.
  const FLICK_WINDOW_MS = 120;
  const trails = new Map<number, { x: number; y: number; t: number }[]>();
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    trails.set(e.pointerId, [{ x: e.clientX, y: e.clientY, t: performance.now() }]);
  };
  const onMove = (e: PointerEvent) => {
    const trail = trails.get(e.pointerId);
    if (!trail) return;
    const now = performance.now();
    trail.push({ x: e.clientX, y: e.clientY, t: now });
    // Keep one point older than the window, so the flick's speed is measured across the whole window.
    while (trail.length > 2 && trail[1]!.t < now - FLICK_WINDOW_MS) trail.shift();
  };
  const onUp = (e: PointerEvent) => {
    sound.unlock();
    const trail = trails.get(e.pointerId);
    trails.delete(e.pointerId);
    if (!trail || e.type === 'pointercancel') return;
    if (phase !== 'ready' || bottleIn > 0) return;
    const now = performance.now();
    const cut = now - FLICK_WINDOW_MS;
    // The last point before the window, timed from the window's start: a finger still on it until then was resting.
    const i = trail.findIndex((p) => p.t >= cut);
    const prev = i === -1 ? trail[trail.length - 1]! : trail[Math.max(0, i - 1)]!;
    const startT = i === 0 ? prev.t : Math.max(prev.t, cut);
    const v = tossFromFlick((e.clientX - prev.x) / sx, (e.clientY - prev.y) / sy, (now - startT) / 1000);
    if (!v) return;
    tosses++;
    bottle = { v, out: tossOutcome(v, handsOf(stageOf(catches), FEET)), t: 0, rot: 0 };
    setPhase('flying');
    sound.layer([{ cue: 'whoosh', at: 0 }]);
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  // ---- The mesh: swell between drawings, flex pump, cheeks, gurgle, head swing, coughs ----
  const warp = (swell: number) => {
    const pos = mesh.geometry.positions;
    const p = pump.x;
    const cg = cough.x;
    for (let i = 0; i < pos.length; i += 2) {
      let x = base[i]! - PAD;
      let y = base[i + 1]! - PAD;
      // The upper body widens: arms, chest and shoulders swell most, the legs least.
      const upper = clamp(1 - Math.abs(y - 150) / 130);
      x = HUNK_W / 2 + (x - HUNK_W / 2) * (1 + (0.13 * swell + 0.1 * p) * upper);
      y = HUNK_H - (HUNK_H - y) * (1 + 0.03 * p - 0.04 * cg);
      if (cheeks > 0.001) {
        const dx = x - HEAD.x;
        const dy = y - (HEAD.y + 8);
        const d = Math.hypot(dx, dy) || 1;
        if (d < 38) {
          const f = cheeks * 16 * (1 - d / 38);
          x += (dx / d) * f;
          y += (dy / d) * f * 0.6;
        }
      }
      if (Math.abs(gurgle) > 0.001) {
        const dx = x - BELLY.x;
        const dy = y - BELLY.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 56) {
          const f = gurgle * 12 * (1 - d / 56);
          x += (dx / d) * f;
          y += (dy / d) * f;
        }
      }
      // The head and neck turn toward the jet.
      if (y < 135) x += headTurn * 14 * clamp((135 - y) / 40);
      pos[i] = x + PAD;
      pos[i + 1] = y + PAD;
    }
    mesh.geometry.getBuffer('aPosition').update();
  };

  drawPips(0);
  let raf = 0;
  const frame = () => {
    const now = performance.now();
    const f = impact.update(now);
    const dt = Math.min(0.05, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    world += dt;
    phaseT += dt;
    const filters: Filter[] = [];

    // ---- Phases ----
    if (phase === 'ready') {
      pose = 'ready';
      if (bottleIn > 0) bottleIn = Math.max(0, bottleIn - dt);
    } else if (phase === 'flying' && bottle) {
      bottle.t += dt;
      bottle.rot += dt * 13;
      if (bottle.t >= bottle.out.t) {
        if (bottle.out.kind === 'caught') catchIt();
        else land();
      }
    } else if (phase === 'chug') {
      pose = 'chug';
      if (held) {
        held.water = clamp(1 - (phaseT - 0.15) / 0.75);
        held.crumple = clamp((phaseT - 0.8) / 0.25);
      }
      gurgle = 0.25 * Math.sin(phaseT * 18) * clamp(phaseT / 0.3);
      if (phaseT >= CHUG_S) {
        // The crumpled bottle is flung away over his shoulder.
        const h = toScreen(hunkPoint(handsIn('chug', stageNow() / 3)[1]));
        const g = new Graphics();
        drawBottle(g, 1, 0);
        g.scale.set(0.9 * k);
        fx.addChild(g);
        bits.push({ g, x: h.x, y: h.y, vx: 260 * k, vy: -520 * k, gravity: 1400 * k, life: 0.9, age: 0, spin: 14, floor: null, grow: 0 });
        gurgle = 0;
        flex();
      }
    } else if (phase === 'flex') {
      pose = 'flex';
      if (phaseT >= FLEX_S) {
        if (fills(catches)) {
          setPhase('brew');
          for (const p of people) if (p.state === 'watch') redrawPerson(p, 'stand');
          floatText('…!?', Math.min(W * 0.09, 36), 0xffffff, 0x0a3d91, X(FEET.x) + 60 * k, Y(170), 1.2, { pop: 1.4 });
          sound.layer([
            { cue: 'gurgle', at: 150 },
            { cue: 'gurgle', at: 900 },
            { cue: 'hush', at: 0 },
          ]);
        } else {
          setPhase('ready');
          newBottle();
        }
      }
    } else if (phase === 'brew') {
      // He freezes; his cheeks balloon and his stomach churns.
      pose = 'cheeks';
      cheeks = easeOut(clamp(phaseT / 1.4));
      gurgle = Math.sin(phaseT * 24) * 0.7 * clamp((phaseT - 0.1) / 0.5) * (0.6 + 0.4 * Math.sin(phaseT * 5));
      impact.shake(2 + 5 * clamp(phaseT / BREW_S));
      if (phaseT > 0.2 && phaseT - dt <= 0.2) floatText('ゴロゴロ…', Math.min(W * 0.07, 28), 0xe0f2ff, 0x3a2a6b, X(FEET.x), Y(475), 1.4, { jp: true, vy: -10 });
      if (phaseT >= BREW_S) {
        gurgle = 0;
        startJet();
      }
    } else if (phase === 'jet') {
      jetT += dt;
      const a = sweepAngle(jetT);
      const crowdAngles = people.map((p) => angleTo(hunkPoint(MOUTH), chestOf(p)));
      for (const i of swept(jetAngle, a, crowdAngles, knockedSet)) knockQueue.push(people[i]!);
      for (const i of swept(jetAngle, a, sand.map((s) => s.angle), tornSet)) tear(i);
      jetAngle = a;
      headTurn = Math.cos(a);
      cheeks = Math.max(0.35, cheeks - dt * 2);
      const across = acrossAt(jetT);
      SURGES.forEach((s, i) => {
        if (!surgeDone.has(i) && across >= s) surge(i);
      });
      // Spray off the jet and foam where it lands.
      const tip = toScreen(jetTip(a));
      if (dt > 0) {
        spawn(tip.x, tip.y, 3, { a: a + Math.PI, spread: 1.2, v0: 160, v1: 460, colours: [0xffffff, 0xbfeaff, 0x7fd4ff], r0: 1.5, r1: 4, gravity: 1000, life: 0.6, shape: 'drop' });
      }
      if (jetT >= JET_S) {
        hiss?.stop();
        hiss = null;
        setPhase('recover');
        pose = 'ready';
      }
    } else if (phase === 'recover') {
      // He shrinks back to skinny, coughs and gives a thumbs up.
      growTarget = 0;
      cheeks = Math.max(0, cheeks - dt * 2);
      headTurn *= Math.max(0, 1 - dt * 6);
      pose = phaseT >= THUMBS_AT ? 'thumbs' : 'ready';
      for (const c of COUGHS_AT) {
        if (phaseT >= c && phaseT - dt < c) {
          cough.kick(1);
          const m = toScreen(hunkPoint(MOUTH));
          spawn(m.x, m.y, 8, { a: -Math.PI / 2, spread: 0.8, v0: 80, v1: 220, colours: [0xbfeaff, 0xffffff], r0: 1.5, r1: 3, gravity: 800, life: 0.6, shape: 'drop' });
          floatText('ゲホッ', Math.min(W * 0.06, 24), 0xffffff, 0x0a3d91, m.x + 40 * k, m.y - 20 * k, 0.8, { jp: true, vy: -18 });
          sound.layer([{ cue: 'cough', at: 0 }]);
        }
      }
      if (phaseT >= THUMBS_AT && phaseT - dt < THUMBS_AT) {
        flashFade = 0.8;
        floatText('HYDRATED', Math.min(W * 0.13, 52), 0xffffff, 0x0a3d91, W / 2, Y(150), 2.6, { pop: 1.8, rot: -0.06, vy: -4 });
        sound.layer([{ cue: 'fanfare', at: 0 }]);
        host.dataset.hydrated = String(Number(host.dataset.hydrated ?? 0) + 1);
      }
      if (phaseT >= RECOVER_S) restart();
    }
    if (knockQueue.length > 0 && !impact.frozen()) {
      // One person at a time: the next waits out the last one's freeze, and any stronger hit still playing.
      const p = knockQueue[0]!;
      if (impact.hit(KNOCK_HIT, { at: toScreen(chestOf(p)), silhouette: personInk(p) })) {
        knockQueue.shift();
        knock(p);
      }
    }
    surgePulse = Math.max(0, surgePulse - dt * 3);

    // ---- His size and pose ----
    const growSpeed = phase === 'recover' ? 4 / SHRUNK_AT : 2.2;
    grow = growTarget > grow ? Math.min(growTarget, grow + dt * growSpeed) : Math.max(growTarget, grow - dt * growSpeed);
    pump.step(dt);
    cough.step(dt);
    const shownStage = pose === 'cheeks' || pose === 'blast' ? 3 : pose === 'thumbs' ? 0 : stageNow();
    const key = `${shownStage}:${pose}`;
    if (key !== shownKey) {
      shownKey = key;
      mesh.texture = textureOf(shownStage, pose);
    }
    warp(clamp(grow - stageNow(), 0, 1));
    const s = scaleOf(grow) * k;
    const idle = phase === 'ready' || phase === 'flying' ? Math.sin(world * 2.4) * 0.012 : 0;
    hunk.scale.set(s * (1 + idle * 0.5), s * (1 - idle));
    hunk.x = X(FEET.x) + (phase === 'brew' ? (Math.random() - 0.5) * 4 * k * cheeks : 0);
    shadow.scale.set(s * (1 + grow * 0.12), s);

    // ---- The bottle ----
    bottleG.clear();
    if (phase === 'ready' && bottleIn <= 0) {
      const bob = Math.sin(world * 3) * 3 * k;
      bottleG.position.set(X(BOTTLE_AT.x), Y(BOTTLE_AT.y) + bob);
      bottleG.rotation = 0;
      bottleG.scale.set(1.6 * k);
      drawBottle(bottleG);
    } else if (phase === 'ready' && bottleIn > 0) {
      // A new bottle pops up.
      const p = 1 - bottleIn / NEW_BOTTLE_S;
      if (p > 0.3) {
        bottleG.position.set(X(BOTTLE_AT.x), Y(BOTTLE_AT.y));
        bottleG.rotation = 0;
        bottleG.scale.set(1.6 * k * easeOutBack((p - 0.3) / 0.7));
        drawBottle(bottleG);
      }
    } else if (phase === 'flying' && bottle) {
      const at = tossAt(bottle.v, bottle.t);
      bottleG.position.set(X(at.x), Y(at.y));
      bottleG.rotation = bottle.rot;
      bottleG.scale.set(lerp(1.6, 1, clamp((BOTTLE_AT.y - at.y) / 420)) * k);
      drawBottle(bottleG);
    } else if (phase === 'chug' && held) {
      const h = toScreen(hunkPoint(handsIn('chug', stageNow() / 3)[1]));
      bottleG.position.set(h.x + 6 * k, h.y - 8 * k);
      bottleG.rotation = -2.3;
      bottleG.scale.set(k * (1 + stageNow() * 0.08));
      drawBottle(bottleG, held.crumple, held.water);
    }

    // ---- The crowd ----
    for (const p of people) {
      p.t += dt;
      if (p.state === 'walk' || p.state === 'watch') {
        const slot = slotOf(p.slot);
        p.ground = slot.y;
        p.y = slot.y;
        const dx = slot.x - p.x;
        if (Math.abs(dx) > 1) p.x += Math.sign(dx) * Math.min(Math.abs(dx), dt * 160);
        if (p.state === 'walk' && Math.abs(dx) <= 1) {
          p.state = 'watch';
          redrawPerson(p, p.slot % 3 === 1 ? 'phone' : 'cheer');
        }
        if (p.state === 'watch' && phase !== 'brew') {
          p.heartIn -= dt;
          p.flashIn -= dt;
          const head = toScreen({ x: p.x, y: p.y - 130 * personScale(p.y) });
          if (p.heartIn <= 0) {
            p.heartIn = 0.9 + Math.random() * 1.4;
            spawn(head.x, head.y, 1, { a: -Math.PI / 2, spread: 0.4, v0: 40, v1: 90, colours: [0xff4d8d, 0xff7aa8], r0: 6, r1: 9, gravity: -40, life: 1.4, shape: 'heart' });
          }
          if (p.pose === 'phone' && p.flashIn <= 0) {
            p.flashIn = 1.2 + Math.random() * 2;
            const ph = toScreen({ x: p.x + 14 * personScale(p.y), y: p.y - 150 * personScale(p.y) });
            spawn(ph.x, ph.y, 1, { a: 0, spread: 0, v0: 0, v1: 0, colours: [0xffffff], r0: 5, r1: 6, gravity: 0, life: 0.18, shape: 'star', grow: 3 });
          }
        }
        const hop = p.state === 'walk' ? Math.abs(Math.sin(p.t * 10)) * 4 : p.pose === 'cheer' && phase !== 'brew' ? Math.abs(Math.sin(p.t * 7 + p.slot)) * 6 : 0;
        p.view.position.set(X(p.x), Y(p.y) - hop * k);
        // Leaning in when he starts to gurgle.
        p.view.rotation = phase === 'brew' ? -p.side * 0.12 : 0;
      } else if (p.state === 'flying') {
        p.vy += 1600 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        if (p.x < 12 || p.x > 348) {
          p.x = clamp(p.x, 12, 348);
          p.vx *= -0.3;
        }
        if (p.y >= p.ground && p.vy > 0) {
          p.y = p.ground;
          if (Math.abs(p.vy) > 300) {
            p.vy *= -0.3;
            p.vx *= 0.5;
            spawn(X(p.x), Y(p.y), 6, { a: -Math.PI / 2, spread: 1, v0: 60, v1: 180, colours: [0xf3d9a0, 0xe0bd7a], r0: 3, r1: 6, gravity: 300, life: 0.5, shape: 'puff', grow: 1 });
          } else {
            p.state = 'down';
            p.vx = 0;
            p.vy = 0;
          }
        }
        p.view.position.set(X(p.x), Y(p.y));
        p.view.rotation = p.rot;
      } else if (p.state === 'down') {
        // Lying flat on the side they fell.
        const flat = Math.sign(p.spin || 1) * (Math.PI / 2);
        p.rot = lerp(p.rot % (Math.PI * 2), flat, clamp(dt * 8));
        p.view.rotation = p.rot;
        p.view.position.set(X(p.x), Y(p.y));
        if (phase === 'recover' && phaseT >= SIT_UP_AT) {
          p.state = 'dazed';
          p.t = 0;
        }
      } else if (p.state === 'dazed') {
        p.rot = lerp(p.rot, 0, clamp(dt * 3));
        p.view.rotation = p.rot + Math.sin(p.t * 5) * 0.08;
        p.view.position.set(X(p.x), Y(p.y));
        if (Math.random() < dt * 6) {
          const head = toScreen({ x: p.x, y: p.y - 140 * personScale(p.y) });
          spawn(head.x + (Math.random() - 0.5) * 20 * k, head.y, 1, { a: -Math.PI / 2, spread: 0.3, v0: 10, v1: 30, colours: [0xffe14d], r0: 3, r1: 4, gravity: 0, life: 0.6, shape: 'star' });
        }
        if (phase === 'recover' && phaseT >= LEAVE_AT) p.state = 'leave';
      } else if (p.state === 'leave') {
        // Wandering off, wobbling.
        p.x += (p.x < FEET.x ? -1 : 1) * dt * 110;
        p.view.rotation = Math.sin(p.t * 6) * 0.15;
        p.view.position.set(X(p.x), Y(p.y) - Math.abs(Math.sin(p.t * 9)) * 3 * k);
      }
      p.view.zIndex = Y(p.state === 'flying' ? p.ground : p.y);
      p.view.scale.set(personScale(p.ground) * k);
    }

    // ---- The jet ----
    jetG.clear();
    if (phase === 'jet') drawJet(jetG);

    // ---- Flying bits ----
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
        if (b.floor !== null && b.y >= b.floor) b.y = b.floor;
      }
      b.g.rotation += b.spin * dt;
      b.g.position.set(b.x, b.y);
      if (b.grow) b.g.scale.set(1 + b.grow * (b.age / b.life));
      b.g.alpha = clamp(1 - (b.age / b.life - 0.6) / 0.4);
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
      const sw = shockwaves[i]!;
      const secs = world - sw.start;
      if (secs >= sw.ms) {
        shockwaves.splice(i, 1);
        continue;
      }
      sw.f.time = secs;
      filters.push(sw.f);
    }
    scene.filters = f.ink ? [...filters, f.ink] : filters;

    // A white flash on a flex and on the thumbs up.
    flashFade = Math.max(0, flashFade - realDt * 4);
    flash.alpha = flashFade * 0.55;
    hint.visible = phase === 'ready' && bottleIn <= 0 && catches === 0;
    hint.alpha = 0.6 + 0.4 * Math.sin(world * 4);

    app.render();

    const hands = toScreen(handsOf(stageOf(catches), FEET));
    host.dataset.state = phase;
    host.dataset.catches = String(catches);
    host.dataset.misses = String(misses);
    host.dataset.tosses = String(tosses);
    host.dataset.stage = String(stageOf(catches));
    host.dataset.grow = grow.toFixed(2);
    host.dataset.crowd = String(people.length);
    host.dataset.knocked = String(knocked);
    host.dataset.knockOrder = knockOrder.join(' ');
    host.dataset.torn = String(torn);
    host.dataset.surges = String(surges);
    host.dataset.rounds = String(rounds);
    host.dataset.bottleReady = phase === 'ready' && bottleIn <= 0 ? '1' : '0';
    host.dataset.bottleX = String(Math.round(X(BOTTLE_AT.x)));
    host.dataset.bottleY = String(Math.round(Y(BOTTLE_AT.y)));
    host.dataset.handsX = String(Math.round(hands.x));
    host.dataset.handsY = String(Math.round(hands.y));
    host.dataset.jetAngle = phase === 'jet' ? jetAngle.toFixed(2) : '';
    host.dataset.down = String(people.filter((p) => p.state === 'down' || p.state === 'flying').length);
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.catches = '0';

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
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      for (const t of textures.values()) t.destroy(true);
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
