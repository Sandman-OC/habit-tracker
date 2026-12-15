import { Container, Graphics, type Text } from 'pixi.js';
import { rays } from '../burst.ts';
import { createImpact, FINISHER_HIT, HEAVY_HIT, LIGHT_HIT, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeOut, easeOutBack, getPixi, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Loop, Sound } from '../sound.ts';
import { drawStar, JOBS_GREEN } from './paper.ts';
import {
  circleSpin,
  drainSpin,
  fly,
  GHOSTER_HP,
  isFlickUp,
  landed,
  MAX_SPIN,
  RESPAWN_S,
  takeThrow,
  throwFromFlick,
  TIER_FROM,
  tierOf,
  type Flight,
  type Hand,
  type Tier,
} from './rules.ts';

/**
 * Résumé Shuriken: the Ghoster, a faceless suit who never writes back,
 * drifts over a night office block. One paper shuriken rests at the bottom
 * centre. Circle a finger round it to spin it up through five colour tiers,
 * then flick up to throw; its spin bends the flight, clockwise right and
 * anticlockwise left. The faster it spins, the harder it hits, through the
 * impact kit's Light, Heavy and Finisher hits. Twelve health shreds the
 * Ghoster and it rises again. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the other games, so a
 * test that controls the page clock can step it frame by frame. The impact
 * kit (impact.ts) turns real time into world time: the Ghoster, the flight
 * and the paper move on world time; the camera, the screen crack and the
 * hit words run on real time, so they play through a freeze.
 * Positions follow the screen; sizes are the plan's 360 x 700 phone units
 * times u.
 */

export interface ShurikenOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** The screen's title and close button end here, in pixels; the health bar goes below them. */
  hudTop: number;
  sound: Sound;
}

export interface ShurikenGame {
  stop(): void;
}

/** Where the Ghoster hovers, as shares of the screen. */
const HOVER_Y = 0.34;
const SWAY_X = 0.26;
/** Where the shuriken in hand rests, as a share of the screen's height. */
const REST_Y = 0.8;
/** How long the Ghoster stays see-through (and throws pass through it), and how often. */
const PHASE_S = 0.9;
const PHASE_EVERY = [2.8, 4.2] as const;
const FIRST_PHASE_S = 3.4;
/** A finger nearer the shuriken's centre than this, in units, adds no spin: its angle jumps about. */
const CIRCLE_MIN_R = 14;
/** A release that moved less than this, in units, with under this much circling, is a tap. */
const TAP_MOVE = 12;
const TAP_SWEEP = 0.6;
/** A flick is read over the finger's last this-many milliseconds. */
const FLICK_WINDOW_MS = 100;
/** A thrown shuriken draws at this share of its resting size, shrinking with height. */
const FLY_SCALE = [0.78, 0.5] as const;
/** How long the MAX hit's shuriken drills into the Ghoster, in real seconds. */
const DRILL_S = 1.9;
const SUIT = 0x1d2340;
const WHITE_HOT = 0xfff4e8;

/** The Heavy hit with its tint frames in the tier's colour; its timing is the kit's own. */
const TINTED_HEAVY: ImpactPreset = { ...HEAVY_HIT, looks: ['black', 'tint', 'ink', 'tint'] };

interface Thrown {
  view: Container;
  f: Flight;
  tier: Tier;
  /** Where it would be with no spin: the straight line its curve is measured from, in units. */
  straightX: number;
  vx0: number;
  t: number;
  trail: { x: number; y: number }[];
}

interface Bit {
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  t: number;
  life: number;
}

interface Ring {
  view: Graphics;
  t: number;
  life: number;
  r0: number;
  r1: number;
  colour: number;
  width: number;
}

interface Pop {
  view: Text;
  t: number;
  life: number;
  rise: number;
}

/** The Ghoster in phone units, feet hanging below the origin: a suit, tie and gloves under a blank head, fading out below the waist. */
function drawGhoster(g: Graphics) {
  // The tail fades in steps: the same outline drawn smaller and fainter.
  for (let i = 0; i < 5; i++) {
    const k = i / 5;
    g.moveTo(-40, 30)
      .quadraticCurveTo(-34, lerp(120, 60, k), -12, lerp(150, 70, k))
      .quadraticCurveTo(0, lerp(112, 60, k), 10, lerp(146, 70, k))
      .quadraticCurveTo(32, lerp(120, 60, k), 40, 30)
      .fill({ color: SUIT, alpha: 0.25 });
  }
  g.poly([-48, -40, 48, -40, 42, 40, -42, 40]).fill(SUIT);
  g.poly([-15, -40, 15, -40, 0, -4]).fill(0xf1f1f6);
  g.poly([-4, -36, 4, -36, 6, 8, 0, 16, -6, 8]).fill(0xc8102e);
  g.moveTo(-44, -34).lineTo(-58, 18).stroke({ width: 14, color: SUIT, cap: 'round' });
  g.moveTo(44, -34).lineTo(58, 18).stroke({ width: 14, color: SUIT, cap: 'round' });
  g.circle(-58, 25, 7).fill(0xe8e6f0);
  g.circle(58, 25, 7).fill(0xe8e6f0);
  g.ellipse(0, -72, 24, 30).fill(0xe8e6f0);
  g.ellipse(0, -64, 14, 8).fill({ color: 0x000000, alpha: 0.1 });
}

/** An eight-point star's outline at (x, y), r across, turned by `rot`: the thrown shuriken in an impact frame. */
function starInk(g: Graphics, x: number, y: number, r: number, rot: number, colour: number) {
  const pts: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rot;
    const rr = i % 2 === 0 ? r : r * 0.3;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.poly(pts).fill(colour);
}

/** A rest-of-the-screen crack: jagged lines out from (x, y), with short side branches. */
function drawCrack(g: Graphics, x: number, y: number, reach: number, colour: number) {
  const arms = 9;
  for (let i = 0; i < arms; i++) {
    let a = (i / arms) * Math.PI * 2 + Math.random() * 0.5;
    let px = x;
    let py = y;
    const len = reach * lerp(0.45, 1, Math.random());
    const steps = 6;
    const pts: number[] = [px, py];
    for (let s = 0; s < steps; s++) {
      a += (Math.random() * 2 - 1) * 0.45;
      const d = len / steps;
      px += Math.cos(a) * d;
      py += Math.sin(a) * d;
      pts.push(px, py);
      if (s > 1 && Math.random() < 0.45) {
        const b = a + (Math.random() < 0.5 ? -1 : 1) * lerp(0.5, 1, Math.random());
        g.moveTo(px, py)
          .lineTo(px + Math.cos(b) * d * 1.2, py + Math.sin(b) * d * 1.2)
          .stroke({ width: 1.5, color: 0xffffff, alpha: 0.8 });
      }
    }
    // A glow in the tier's colour under a hard white line.
    g.poly(pts, false).stroke({ width: 7, color: colour, alpha: 0.35, join: 'miter' });
    g.poly(pts, false).stroke({ width: 2.4, color: 0xffffff, alpha: 0.95, join: 'miter' });
  }
  g.circle(x, y, reach * 0.08).stroke({ width: 2, color: 0xffffff, alpha: 0.9 });
}

export async function startShuriken(o: ShurikenOptions): Promise<ShurikenGame> {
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

  // The scene is what the impact kit punches, shakes and inks; the crack, the
  // edge glow, the hit words and the HUD stay readable over its frames.
  const scene = new Container();
  const impact = createImpact({ host, scene, W, H, sound });
  const crackLayer = new Container();
  const edgeGlow = new Graphics();
  const words = new Container();
  const hud = new Container();
  stage.addChild(scene, impact.layer, crackLayer, edgeGlow, words, hud);

  // ---- A night office block: lit and dark windows, a dark street, low roofs. ----
  const back = new Graphics();
  const bands = 24;
  // The sky runs past every edge so a shake or the camera punch never shows the page behind it.
  const edge = 60;
  for (let i = 0; i < bands; i++) {
    const p = i / (bands - 1);
    const c = (Math.round(lerp(0x0b, 0x1a, p)) << 16) | (Math.round(lerp(0x10, 0x22, p)) << 8) | Math.round(lerp(0x20, 0x38, p));
    back.rect(-edge, (i * H) / bands - (i === 0 ? edge : 0), W + edge * 2, H / bands + 1 + (i === 0 || i === bands - 1 ? edge : 0)).fill(c);
  }
  const sx = W / 360;
  for (let i = 0; i < 40; i++) {
    const lit = Math.random() < 0.45;
    back.rect((20 + (i % 8) * 42) * sx, (90 + Math.floor(i / 8) * 34) * u, 28 * sx, 20 * u).fill(lit ? { color: 0xffd678, alpha: 0.22 } : { color: 0xffffff, alpha: 0.04 });
  }
  const groundY = H * (550 / 700);
  for (let i = 0; i < 4; i++) back.rect((10 + i * 90) * sx, groundY - 40 * u, 70 * sx, 40 * u).fill(0x0e1324);
  back.rect(-edge, groundY, W + edge * 2, H - groundY + edge).fill(0x070a14);
  scene.addChild(back);

  const ghost = new Container();
  const ghostBody = new Graphics();
  drawGhoster(ghostBody);
  const stuckLayer = new Container();
  ghost.addChild(ghostBody, stuckLayer);
  ghost.scale.set(u);
  const trails = new Graphics();
  const flying = new Container();
  const bitsLayer = new Container();
  const ringsLayer = new Container();

  // ---- The shuriken in hand: a halo, speed streaks, a blur disc, the star and its white-hot core. ----
  const restX = W / 2;
  const restY = H * REST_Y;
  const rest = new Container();
  const guide = new Graphics();
  const halo = new Graphics();
  const streaks = new Graphics();
  const blur = new Graphics();
  const restStar = new Graphics();
  const core = new Graphics();
  rest.addChild(halo, streaks, blur, restStar, core);
  rest.position.set(restX, restY);
  // The ring a finger circles along: faint, with arrows going both ways.
  const guideR = 70 * u;
  guide.circle(restX, restY, guideR).stroke({ width: 2 * u, color: 0xffffff, alpha: 0.14 });
  for (const a of [-0.6, Math.PI - 0.6]) {
    const ax = restX + Math.cos(a) * guideR;
    const ay = restY + Math.sin(a) * guideR;
    const t = a + Math.PI / 2;
    guide.poly([ax + Math.cos(t) * 8 * u, ay + Math.sin(t) * 8 * u, ax + Math.cos(t + 2.5) * 7 * u, ay + Math.sin(t + 2.5) * 7 * u, ax + Math.cos(t - 2.5) * 7 * u, ay + Math.sin(t - 2.5) * 7 * u]).fill({ color: 0xffffff, alpha: 0.22 });
  }
  scene.addChild(ghost, trails, ringsLayer, bitsLayer, guide, rest, flying);

  // ---- HUD ----
  const bar = new Graphics();
  const barW = 160 * u;
  const barX = W / 2 - barW / 2;
  const barY = o.hudTop + 10;
  const meter = new Graphics();
  const meterW = 150 * u;
  const meterX = restX - meterW / 2;
  const meterY = restY + 56 * u;
  const tierText = bigText('', 13 * u, 0xffffff, 0x000000, 13 * u * 0.2);
  tierText.position.set(restX, meterY + 22 * u);
  const hint = bigText('CIRCLE TO SPIN · FLICK UP', 15 * u, 0xffffff, 0x000000, 15 * u * 0.2);
  hint.position.set(W / 2, restY - 78 * u);
  hud.addChild(bar, meter, tierText, hint);

  // ---- State ----
  const gh = { x: W / 2, y: H * HOVER_Y, t: 0, hp: GHOSTER_HP, phaseIn: FIRST_PHASE_S, phasing: 0, recoil: 0, kick: 0, alive: true, respawn: 0, rise: 1 };
  let hand: Hand = landed();
  let handIn = 1;
  let shownTier = tierOf(0);
  let thrown: Thrown | null = null;
  let bits: Bit[] = [];
  let rings: Ring[] = [];
  let pops: Pop[] = [];
  let tierWord: Pop | null = null;
  let cracks: { view: Graphics; t: number }[] = [];
  let drill: { view: Graphics; t: number; x: number; y: number; sparkIn: number } | null = null;
  let maxGlow = 0;
  let sparkIn = 0;
  let restRot = 0;
  let whine: Loop | null = null;
  let hits = 0;
  let throws = 0;
  let shreds = 0;
  let lastWord = '';
  let lastDrift = 0;
  let lastTier = '';
  let world = 0;
  let raf = 0;
  let stopped = false;

  /** The one finger working the shuriken: its circling and the path its flick is read from. */
  let finger: { id: number; x0: number; y0: number; angle: number | null; swept: number; moved: number; samples: { x: number; y: number; t: number }[] } | null = null;

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, jp: boolean, life: number, rot = 0, rise = 18) => {
    const t = bigText(text, size * u, fill, stroke, size * u * 0.18, jp ? JAPANESE : undefined);
    t.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    t.rotation = rot;
    words.addChild(t);
    pops.push({ view: t, t: 0, life, rise });
    lastWord = text;
  };

  /** Paper strips and sparks: the clean choice, no blood. */
  const burst = (x: number, y: number, n: number, o2: { a?: number; spread?: number; v0: number; v1: number; colours: number[]; r0: number; r1: number; g: number; l0: number; l1: number; dots?: boolean }) => {
    for (let i = 0; i < n; i++) {
      const a = o2.a === undefined ? Math.random() * Math.PI * 2 : o2.a + (Math.random() * 2 - 1) * (o2.spread ?? 0);
      const v = lerp(o2.v0, o2.v1, Math.random()) * u;
      const r = lerp(o2.r0, o2.r1, Math.random()) * u;
      const c = o2.colours[i % o2.colours.length]!;
      const view = o2.dots ? new Graphics().rect(-r * 0.4, -r * 2.6, r * 0.8, r * 5.2).fill(c) : new Graphics().rect(-r * 0.5, -r * 2.2, r, r * 4.4).fill(c);
      // White strips are paper: two ruled lines on each.
      if (!o2.dots && (c === 0xffffff || c === 0xe8ecf2)) view.rect(-r * 0.3, -r * 1.4, r * 0.6, 1).fill(0x99aaaa).rect(-r * 0.3, -r * 0.4, r * 0.6, 1).fill(0x99aaaa);
      view.rotation = o2.dots ? a + Math.PI / 2 : Math.random() * Math.PI * 2;
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: o2.dots ? 0 : Math.random() * 24 - 12, g: o2.g * u, t: 0, life: lerp(o2.l0, o2.l1, Math.random()) });
    }
  };

  const sparkle = (x: number, y: number, size: number, colour: number) => {
    const view = new Graphics();
    rays(view, 0, 0, colour, 10 + size * 4, 4 * u, (30 + size * 14) * u);
    view.circle(0, 0, (6 + size * 2) * u).fill(0xffffff);
    view.position.set(x, y);
    bitsLayer.addChild(view);
    bits.push({ view, x, y, vx: 0, vy: 0, vr: 0, g: 0, t: 0, life: 0.16 + size * 0.04 });
  };

  const ring = (x: number, y: number, r0: number, r1: number, colour: number, width: number, life: number) => {
    const view = new Graphics();
    view.position.set(x, y);
    ringsLayer.addChild(view);
    rings.push({ view, t: 0, life, r0: r0 * u, r1: r1 * u, colour, width: width * u });
  };

  const crack = (x: number, y: number, colour: number, reach: number) => {
    const view = new Graphics();
    drawCrack(view, x, y, reach, colour);
    crackLayer.addChild(view);
    cracks.push({ view, t: 0 });
  };

  /** The Ghoster where it is now in one colour, with the shuriken at the hit point: an impact frame's silhouette. */
  const ghostInk = (hx: number, hy: number, rot: number, scale: number) => (g: Graphics, colour: number) => {
    const X = (v: number) => gh.x + v * u;
    const Y = (v: number) => gh.y + v * u;
    g.moveTo(X(-40), Y(30)).quadraticCurveTo(X(-34), Y(120), X(-12), Y(150)).quadraticCurveTo(X(0), Y(112), X(10), Y(146)).quadraticCurveTo(X(32), Y(120), X(40), Y(30)).fill(colour);
    g.poly([X(-48), Y(-40), X(48), Y(-40), X(42), Y(40), X(-42), Y(40)]).fill(colour);
    g.moveTo(X(-44), Y(-34)).lineTo(X(-58), Y(18)).stroke({ width: 14 * u, color: colour, cap: 'round' });
    g.moveTo(X(44), Y(-34)).lineTo(X(58), Y(18)).stroke({ width: 14 * u, color: colour, cap: 'round' });
    g.ellipse(X(0), Y(-72), 24 * u, 30 * u).fill(colour);
    // The shuriken in the opposite colour, so it reads against the body.
    starInk(g, hx, hy, 34 * u * scale * 1.3, rot, colour === 0x000000 ? 0xffffff : 0x000000);
  };

  /** Redraws the shuriken in hand for its tier: the paper takes the tier's colour; MAX adds a white-hot core. */
  const drawRest = (tier: Tier) => {
    restStar.clear();
    drawStar(restStar, { colour: tier.colour });
    restStar.scale.set(u);
    core.clear();
    if (tier.name === 'max') {
      core.circle(0, 0, 13 * u).fill({ color: 0xffffff, alpha: 0.35 });
      core.circle(0, 0, 8 * u).fill(WHITE_HOT);
    }
  };
  drawRest(shownTier);

  /** A climb to a new tier: a ring bursts out in its colour with a whoosh and its word; MAX starts the whine. */
  const tierUp = (tier: Tier) => {
    ring(restX, restY, 30, 120 + tier.level * 25, tier.colour, 5 + tier.level * 2, 0.45);
    ring(restX, restY, 20, 80 + tier.level * 15, 0xffffff, 2, 0.3);
    burst(restX, restY, 8 + tier.level * 4, { v0: 200, v1: 420, colours: [tier.colour, 0xffffff], r0: 1.2, r1: 2.2, g: 0, l0: 0.2, l1: 0.4, dots: true });
    play('tier-up');
    if (tier.name === 'max') play('power-up');
    impact.shake(2 + tier.level * 2);
    // A quick climb shows only the newest tier's word, never a pile of them.
    if (tierWord && !tierWord.view.destroyed) tierWord.t = tierWord.life;
    pop(tier.name === 'max' ? 'MAX!' : `${tier.word}!`, restX, restY - 70 * u, 20 + tier.level * 4, tier.colour, 0x000000, false, 0.8, (Math.random() - 0.5) * 0.2, 30);
    tierWord = pops[pops.length - 1]!;
  };

  const showTier = (tier: Tier) => {
    if (tier.level === shownTier.level) return;
    const up = tier.level > shownTier.level;
    shownTier = tier;
    drawRest(tier);
    if (up) tierUp(tier);
    if (tier.name === 'max' && !whine) whine = sound.whine();
    if (tier.name !== 'max' && whine) {
      whine.stop();
      whine = null;
    }
  };

  const ready = () => {
    hand = landed();
    handIn = 0;
    finger = null;
    shownTier = tierOf(0);
    drawRest(shownTier);
  };

  const throwNow = (vx: number, vy: number) => {
    const shot = takeThrow(hand);
    if (!shot) return;
    hand = shot.hand;
    const tier = tierOf(shot.spin);
    const view = new Container();
    const star = drawStar(new Graphics(), { colour: tier.colour });
    view.addChild(star);
    if (tier.name === 'max') view.addChild(new Graphics().circle(0, 0, 9).fill(WHITE_HOT));
    view.scale.set(FLY_SCALE[0] * u);
    view.position.set(restX, restY);
    view.rotation = restRot;
    flying.addChild(view);
    thrown = { view, f: { x: restX / u, y: restY / u, vx, vy, spin: shot.spin }, tier, straightX: restX / u, vx0: vx, t: 0, trail: [] };
    throws++;
    lastTier = tier.name;
    play('whoosh');
    if (tier.level >= 2) play('swoosh');
    // The throw lets go of the shuriken in hand: no spin stays behind, its tier word clears from the flight's path, and the whine follows it into the air.
    if (tierWord && !tierWord.view.destroyed) tierWord.t = tierWord.life;
    shownTier = tierOf(0);
    if (tier.name !== 'max' && whine) {
      whine.stop();
      whine = null;
    }
  };

  const land = (t: Thrown) => {
    lastDrift = Math.round((t.f.x - t.straightX) * u);
    t.view.destroy({ children: true });
    thrown = null;
    if (whine) {
      whine.stop();
      whine = null;
    }
    ready();
  };

  const hit = (t: Thrown) => {
    const { tier } = t;
    const x = t.f.x * u;
    const y = t.f.y * u;
    gh.hp -= tier.damage;
    hits++;
    const killed = gh.hp <= 0;
    const rot = t.view.rotation;
    const scale = t.view.scale.x / u;
    const at = { x, y };
    const silhouette = ghostInk(x, y, rot, scale);

    // The hit itself, through the impact kit: heavier and longer with each tier.
    let preset: ImpactPreset = tier.hit === 'light' ? LIGHT_HIT : tier.hit === 'finisher' ? FINISHER_HIT : TINTED_HEAVY;
    // The shred is never a Light hit: it holds at least as long as a Heavy one.
    if (killed && preset === LIGHT_HIT) preset = HEAVY_HIT;
    impact.hit(preset, { at, silhouette, tint: tier.colour });

    // The shuriken stays stuck in the suit; at MAX it drills in, spinning, through the freeze.
    const stuck = drawStar(new Graphics(), { colour: tier.colour });
    stuck.position.set((x - gh.x) / u, (y - gh.y) / u);
    stuck.rotation = rot;
    stuck.scale.set(0.55);
    stuckLayer.addChild(stuck);
    if (tier.name === 'max') drill = { view: stuck, t: 0, x, y, sparkIn: 0 };

    gh.recoil = 1 + tier.level * 0.4;
    gh.kick = 1 + tier.level;
    play('thunk');
    if (tier.level >= 1) play('crack');
    const level = tier.level;
    const word = level === 4 ? 'ズガァン' : level >= 2 ? 'ズドンッ' : level === 1 ? 'ズドッ' : 'ドッ';
    const stroke = level === 0 ? 0x000000 : tier.colour;
    // A shredding hit leaves the words to ビリビリッ and GHOSTED BACK, which would crowd its own.
    if (!killed) pop(word, x + (Math.random() * 40 - 20) * u, y - (34 + level * 8) * u, 24 + level * 8, 0xffffff, stroke, true, level === 4 ? 2.2 : 0.7 + level * 0.15, Math.random() * 0.4 - 0.2);
    sparkle(x, y, level, level === 0 ? 0xffffff : tier.colour);
    burst(x, y, 6 + level * 6, { a: Math.atan2(t.f.vy, t.f.vx), spread: 1.2 + level * 0.3, v0: 80, v1: 300 + level * 80, colours: [0xffffff], r0: 2, r1: 4, g: 600, l0: 0.4, l1: 0.8 });
    if (level >= 1) {
      burst(x, y, 10 + level * 8, { v0: 200, v1: 500 + level * 120, colours: [tier.colour, 0xffffff], r0: 1.4, r1: 2.6, g: 200, l0: 0.25, l1: 0.6, dots: true });
      ring(x, y, 10, 90 + level * 40, tier.colour, 6 + level * 2, 0.35 + level * 0.08);
    }
    if (tier.hit === 'heavy-crack' || tier.hit === 'finisher') {
      crack(x, y, tier.colour, Math.hypot(W, H) * (tier.hit === 'finisher' ? 0.75 : 0.5));
      play('shatter');
    }
    if (tier.hit === 'finisher') {
      ring(x, y, 20, 420, 0xffffff, 10, 0.7);
      ring(x, y, 10, 300, tier.colour, 18, 0.9);
      pop('MAX HIT', W / 2, H * 0.12 + 20 * u, 22, tier.colour, 0x000000, false, 2.2, -0.05, 6);
    }

    if (killed) {
      gh.alive = false;
      gh.respawn = RESPAWN_S;
      shreds++;
      impact.shake(14);
      play('shred');
      play('boom');
      burst(gh.x, gh.y, 70, { v0: 150, v1: 600, colours: [0xffffff, 0xe8ecf2, SUIT], r0: 4, r1: 9, g: 500, l0: 1, l1: 1.9 });
      pop('ビリビリッ', W / 2, H * (139 / 700), 36, 0xffffff, 0x000000, true, 1.6, 0.08);
      pop('GHOSTED BACK', W / 2, H * (189 / 700), 32, JOBS_GREEN, 0x000000, false, 1.9, -0.08);
      drill = null;
    }
  };

  /** Where a straight-up throw now would reach the Ghoster's height, in pixels and milliseconds: read by tests that aim. */
  const aim = () => {
    let f: Flight = { x: restX / u, y: restY / u, vx: 0, vy: -1500, spin: hand.spin };
    let ms = 0;
    while (f.y * u > gh.y && ms < 2000) {
      f = fly(f, 1 / 120);
      ms += 1000 / 120;
    }
    return { x: Math.round(f.x * u), ms: Math.round(ms) };
  };

  const report = () => {
    const d = host.dataset;
    d.state = gh.alive ? (gh.rise < 1 ? 'rising' : 'alive') : 'shredded';
    d.hp = String(Math.max(0, gh.hp));
    d.hits = String(hits);
    d.throws = String(throws);
    d.shreds = String(shreds);
    d.flying = thrown ? '1' : '0';
    d.ready = hand.ready ? '1' : '0';
    d.spin = hand.spin.toFixed(2);
    d.tier = tierOf(hand.spin).name;
    d.word = lastWord;
    d.lastTier = lastTier;
    d.lastDrift = String(lastDrift);
    d.phasing = gh.phasing > 0 ? '1' : '0';
    d.phaseIn = gh.phaseIn.toFixed(2);
    d.ghosterX = String(Math.round(gh.x));
    d.ghosterY = String(Math.round(gh.y));
    const a = aim();
    d.aimX = String(a.x);
    d.aimMs = String(a.ms);
  };

  const frame = () => {
    const now = performance.now();
    const f = impact.update(now);
    const dt = Math.min(0.05, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    world += dt;
    scene.filters = f.ink ? [f.ink] : [];

    // The Ghoster drifts side to side and bobs; a respawn drops it in from above.
    if (gh.alive) {
      gh.t += dt;
      gh.x = W / 2 + Math.sin(gh.t * 0.9) * W * SWAY_X;
      gh.y = H * HOVER_Y + Math.sin(gh.t * 1.7) * 18 * u - (1 - gh.rise) * 300 * u;
      gh.phaseIn -= dt;
      if (gh.phaseIn <= 0) {
        gh.phasing = PHASE_S;
        gh.phaseIn = lerp(PHASE_EVERY[0], PHASE_EVERY[1], Math.random());
        pop('フッ', gh.x, gh.y - 120 * u, 24, 0xc9d6ff, 0x000000, true, 0.6);
      }
      gh.phasing = Math.max(0, gh.phasing - dt);
      gh.recoil = Math.max(0, gh.recoil - dt * 4);
      gh.kick = Math.max(0, gh.kick - dt * 6);
      if (gh.rise < 1) gh.rise = Math.min(1, gh.rise + dt * 1.5);
    } else {
      gh.respawn -= dt;
      if (gh.respawn <= 0) {
        Object.assign(gh, { hp: GHOSTER_HP, alive: true, rise: 0, phasing: 0, phaseIn: FIRST_PHASE_S });
        stuckLayer.removeChildren().forEach((c) => c.destroy());
        pop('AGAIN', W / 2, H * 0.2, 20, 0xffffff, 0x000000, false, 1);
      }
    }

    // ---- The shuriken in hand: spin drains with no finger on it; its tier sets its colour. ----
    if (hand.ready) {
      if (!finger) hand = { ...hand, spin: drainSpin(hand.spin, dt) };
      showTier(tierOf(hand.spin));
      handIn = Math.min(1, handIn + dt / 0.25);
    }
    const tier = hand.ready ? shownTier : tierOf(0);
    const spinAbs = Math.abs(hand.spin);
    // Turns a second on screen; an unspun one still turns slowly, so it reads as ready.
    const turnRate = hand.ready ? (spinAbs < 0.3 ? 0.25 : hand.spin) : 0;
    restRot += turnRate * Math.PI * 2 * dt;
    rest.visible = hand.ready;
    guide.visible = hand.ready;
    guide.alpha = clamp(1 - spinAbs / 3) * 0.9 + 0.1;
    if (hand.ready) {
      const s = easeOutBack(handIn);
      rest.scale.set(s);
      const max = tier.name === 'max';
      const tremble = max ? 2.6 * u : tier.level === 3 ? 0.8 * u : 0;
      rest.position.set(restX + (Math.random() * 2 - 1) * tremble, restY + (Math.random() * 2 - 1) * tremble);
      restStar.rotation = restRot;
      const pulse = 0.5 + 0.5 * Math.sin(world * (6 + spinAbs * 2));
      halo.clear();
      if (tier.level > 0) {
        const r = (44 + tier.level * 9) * u;
        halo.circle(0, 0, r * 1.35).fill({ color: tier.colour, alpha: 0.06 + 0.03 * tier.level });
        halo.circle(0, 0, r).fill({ color: tier.colour, alpha: 0.1 + 0.05 * tier.level + pulse * 0.06 });
      }
      blur.clear();
      // Past about 2 turns a second the eye sees a blurred disc in the paper's colour.
      const blurA = clamp((spinAbs - 1.5) / 6) * 0.55;
      if (blurA > 0) blur.circle(0, 0, 34 * u).fill({ color: tier.colour, alpha: blurA });
      streaks.clear();
      if (tier.level >= 2) {
        const n = 6 + tier.level * 3;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + restRot * 0.35;
          const r0 = (40 + (i % 3) * 6) * u;
          const len = (0.25 + tier.level * 0.08) * Math.sign(hand.spin || 1);
          streaks.arc(0, 0, r0, a, a + len).stroke({ width: (1.5 + tier.level * 0.6) * u, color: i % 2 ? 0xffffff : tier.colour, alpha: 0.75 });
        }
      }
      core.alpha = max ? 0.7 + pulse * 0.3 : 1;
      core.scale.set(max ? 1 + pulse * 0.25 : 1);
      // MAX sheds sparks off its tips, flung along the spin.
      if (max) {
        sparkIn -= dt;
        while (sparkIn <= 0) {
          sparkIn += 0.03;
          const a = Math.random() * Math.PI * 2;
          const tx = restX + Math.cos(a) * 30 * u;
          const ty = restY + Math.sin(a) * 30 * u;
          const ta = a + (Math.PI / 2) * Math.sign(hand.spin);
          burst(tx, ty, 1, { a: ta, spread: 0.3, v0: 220, v1: 420, colours: [Math.random() < 0.5 ? 0xffffff : tier.colour], r0: 1, r1: 1.8, g: 500, l0: 0.25, l1: 0.5, dots: true });
        }
      }
    }
    whine?.set(clamp((spinAbs - TIER_FROM[3]) / (MAX_SPIN - TIER_FROM[3])));

    // ---- The throw in flight: gravity, the spin's curve, a trail in its colour. ----
    trails.clear();
    if (thrown) {
      const t = thrown;
      t.f = fly(t.f, dt);
      t.t += dt;
      t.straightX += t.vx0 * dt;
      t.view.rotation += (Math.abs(t.f.spin) < 0.3 ? 4 : t.f.spin) * Math.PI * 2 * dt;
      const px = t.f.x * u;
      const py = t.f.y * u;
      t.view.position.set(px, py);
      const rise = clamp((restY - py) / Math.max(1, restY - H * HOVER_Y));
      t.view.scale.set(lerp(FLY_SCALE[0], FLY_SCALE[1], rise) * u);
      if (dt > 0) {
        t.trail.push({ x: px, y: py });
        if (t.trail.length > 6 + t.tier.level * 3) t.trail.shift();
      }
      const width = (3 + t.tier.level * 3) * u;
      for (let i = 1; i < t.trail.length; i++) {
        const k = i / t.trail.length;
        const a = t.trail[i - 1]!;
        const b = t.trail[i]!;
        trails.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: width * k, color: t.tier.colour, alpha: 0.15 + k * 0.5, cap: 'round' });
      }
      const solid = gh.alive && gh.rise >= 1 && gh.phasing <= 0;
      if (solid && Math.abs(px - gh.x) < 48 * u && Math.abs(py - gh.y + 10 * u) < 90 * u) {
        hit(t);
        land(t);
      } else if (py < -60 || px < -60 || px > W + 60 || py > H + 60) {
        land(t);
      }
    }

    // ---- The MAX hit's drill: the stuck shuriken spins on, sinking in and throwing sparks, on real time. ----
    if (drill) {
      drill.t += realDt;
      const k = clamp(drill.t / DRILL_S);
      drill.view.rotation += lerp(MAX_SPIN, 0.5, easeOut(k)) * Math.PI * 2 * realDt;
      drill.view.scale.set(lerp(0.75, 0.42, easeOut(k)));
      drill.sparkIn -= realDt;
      while (drill.sparkIn <= 0 && k < 0.85) {
        drill.sparkIn += 0.025;
        burst(gh.x + drill.view.x * u, gh.y + drill.view.y * u, 2, { v0: 250, v1: 520, colours: [0xffffff, 0xff1f3d, 0xffd0a0], r0: 1, r1: 2, g: 700, l0: 0.25, l1: 0.55, dots: true });
      }
      if (k >= 1) drill = null;
    }
    maxGlow = clamp(maxGlow + ((hand.ready && shownTier.name === 'max') || thrown?.tier.name === 'max' || drill ? 1 : -1) * realDt * 4);

    for (const b of bits) {
      b.t += dt;
      b.vy += b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.view.position.set(b.x, b.y);
      b.view.rotation += b.vr * dt;
      b.view.alpha = Math.min(1, (1 - b.t / b.life) * 2);
      if (b.t >= b.life) b.view.destroy();
    }
    bits = bits.filter((b) => b.t < b.life);

    for (const r of rings) {
      r.t += dt;
      const k = clamp(r.t / r.life);
      r.view.clear();
      r.view.circle(0, 0, lerp(r.r0, r.r1, easeOut(k))).stroke({ width: Math.max(0.5, r.width * (1 - k)), color: r.colour, alpha: 1 - k * 0.8 });
      if (r.t >= r.life) r.view.destroy();
    }
    rings = rings.filter((r) => r.t < r.life);

    // The crack holds a second on real time, then fades.
    for (const c of cracks) {
      c.t += realDt;
      c.view.alpha = c.t < 1.1 ? 1 : clamp(1 - (c.t - 1.1) / 0.6);
      if (c.t >= 1.7) c.view.destroy();
    }
    cracks = cracks.filter((c) => c.t < 1.7);

    for (const p of pops) {
      p.t += realDt;
      const grow = p.t < 0.12 ? lerp(1.9, 1, easeOutBack(p.t / 0.12)) : 1;
      p.view.scale.set(grow);
      p.view.y -= p.rise * u * realDt;
      p.view.alpha = p.t > p.life * 0.7 ? clamp(1 - (p.t - p.life * 0.7) / (p.life * 0.3)) : 1;
      if (p.t >= p.life) p.view.destroy();
    }
    pops = pops.filter((p) => p.t < p.life);

    // The screen's edges glow crimson while MAX is in hand, in the air or drilling.
    edgeGlow.clear();
    if (maxGlow > 0) {
      const pulse = 0.75 + 0.25 * Math.sin(world * 14);
      for (let i = 0; i < 7; i++) {
        const w = 7 * u;
        const inset = i * w + w / 2;
        edgeGlow.rect(inset, inset, W - inset * 2, H - inset * 2).stroke({ width: w, color: 0xff1f3d, alpha: maxGlow * pulse * 0.55 * (1 - i / 7) ** 2 });
      }
    }

    // Draw the Ghoster where it is now: faint while it phases, jolted back by a hit, harder the higher the tier.
    ghost.visible = gh.alive;
    ghost.alpha = gh.phasing > 0 ? 0.22 : 1;
    const jolt = Math.min(1, gh.recoil);
    ghost.position.set(gh.x + (gh.recoil ? (Math.random() * 8 - 4) * gh.recoil * u : 0), gh.y - jolt * 6 * u - gh.kick * 8 * u);
    bar.clear();
    if (gh.alive) {
      bar.roundRect(barX, barY, barW, 8 * u, 4 * u).fill({ color: 0x000000, alpha: 0.5 });
      bar.roundRect(barX, barY, (barW * Math.max(0, gh.hp)) / GHOSTER_HP, 8 * u, 4 * u).fill(JOBS_GREEN);
    }

    // The spin meter under the shuriken: filled in the tier's colour, notched where each tier starts.
    meter.clear();
    meter.visible = hand.ready;
    tierText.visible = hand.ready;
    if (hand.ready) {
      meter.roundRect(meterX, meterY, meterW, 7 * u, 3.5 * u).fill({ color: 0x000000, alpha: 0.55 });
      meter.roundRect(meterX, meterY, (meterW * spinAbs) / MAX_SPIN, 7 * u, 3.5 * u).fill(tier.colour);
      for (const from of TIER_FROM.slice(1, 4)) meter.rect(meterX + (meterW * from) / MAX_SPIN - 0.5, meterY - 2 * u, 1.5, 11 * u).fill({ color: 0xffffff, alpha: 0.6 });
      tierText.text = tier.level === 0 ? (spinAbs > 0.05 ? 'SPIN IT' : '') : tier.word;
      tierText.style.fill = tier.colour;
    }
    hint.visible = hand.ready && throws === 0 && spinAbs < 0.05;

    app.render();
    report();
    if (!stopped) raf = requestAnimationFrame(frame);
  };

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    if (finger) return;
    const now = performance.now();
    const r = Math.hypot(e.clientX - restX, e.clientY - restY) / u;
    finger = { id: e.pointerId, x0: e.clientX, y0: e.clientY, angle: r >= CIRCLE_MIN_R ? Math.atan2(e.clientY - restY, e.clientX - restX) : null, swept: 0, moved: 0, samples: [{ x: e.clientX, y: e.clientY, t: now }] };
  };

  const onMove = (e: PointerEvent) => {
    if (!finger || e.pointerId !== finger.id) return;
    const now = performance.now();
    finger.samples.push({ x: e.clientX, y: e.clientY, t: now });
    if (finger.samples.length > 40) finger.samples.shift();
    finger.moved = Math.max(finger.moved, Math.hypot(e.clientX - finger.x0, e.clientY - finger.y0) / u);
    // Circling: the angle swept round the shuriken's centre spins it, either way round.
    const r = Math.hypot(e.clientX - restX, e.clientY - restY) / u;
    if (r < CIRCLE_MIN_R) {
      finger.angle = null;
      return;
    }
    const a = Math.atan2(e.clientY - restY, e.clientX - restX);
    if (finger.angle !== null && hand.ready) {
      let d = a - finger.angle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      hand = { ...hand, spin: circleSpin(hand.spin, d) };
      finger.swept += Math.abs(d);
    }
    finger.angle = a;
  };

  const onUp = (e: PointerEvent) => {
    sound.unlock();
    if (!finger || e.pointerId !== finger.id) return;
    const g = finger;
    finger = null;
    if (e.type === 'pointercancel' || !hand.ready) return;
    const now = performance.now();
    const endX = e.clientX;
    const endY = e.clientY;
    if (g.moved < TAP_MOVE && g.swept < TAP_SWEEP) {
      // A tap throws straight up, spin and all.
      const v = throwFromFlick(0, 0, 0.05);
      throwNow(v.vx, v.vy);
      return;
    }
    // The flick is the finger's last stretch: from the oldest point in the window to where it lifts.
    const inWindow = g.samples.filter((s) => now - s.t <= FLICK_WINDOW_MS);
    let from = inWindow[0];
    if (!from || now - from.t < 16) from = g.samples[Math.max(0, g.samples.length - 1 - inWindow.length)] ?? g.samples[0]!;
    const dx = (endX - from.x) / u;
    const dy = (endY - from.y) / u;
    const secs = Math.max(0.016, (now - from.t) / 1000);
    if (isFlickUp(dx, dy, secs)) {
      const v = throwFromFlick(dx, dy, secs);
      throwNow(v.vx, v.vy);
    }
    // Otherwise the finger just lets go: it keeps spinning and slows down.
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
      whine?.stop();
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
