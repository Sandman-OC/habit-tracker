import { ColorMatrixFilter, Container, Graphics, Sprite, Text, Texture, type Filter } from 'pixi.js';
import { ShockwaveFilter, ZoomBlurFilter } from 'pixi-filters';
import { tierColour } from '../../theme.ts';
import { createImpact, FINISHER_HIT, HEAVY_HIT, type ImpactLook, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Loop, Sound } from '../sound.ts';
import { DeformBody } from './body.ts';
import type { FighterDef } from './fighter.ts';
import {
  COMBO_WINDOW_MS,
  damageFor,
  FistLock,
  MAX_POWER,
  MIN_POWER,
  punchFromDrag,
  ROUND_MS,
  THUG_HP,
  tierMultiplier,
  type Punch,
  type Zone,
} from './rules.ts';

/**
 * The fight engine: one opponent, a fist you pull back and release, and the
 * anime hit effects. Any FighterDef can be fought; the Slacker is the first.
 *
 * Time comes from requestAnimationFrame's clock, as in the check-in effects,
 * so a test that controls the page clock can step the fight frame by frame.
 * The impact kit (impact.ts) runs two clocks: real time, which the round
 * timer, the fist's recharge and the impact frames use, and world time, which
 * stands still in a hit's freeze and crawls in its slow motion. Sway,
 * springs, dust and particles move on world time.
 *
 * One punch at a time: a release locks the fist for RECHARGE_MS while a ring
 * around it fills. Every hit is a Heavy hit, a full pull a longer one, and
 * the K.O. blow a Finisher.
 */

export interface FightOptions {
  /** The element the canvas goes into; its data attributes report the fight's state. */
  host: HTMLElement;
  fighter: FighterDef;
  tierLevel: number;
  tierName: string;
  sound: Sound;
  onEnd(result: FightResult): void;
}

export interface FightResult {
  outcome: 'ko' | 'time';
  /** From FIGHT! to the KO blow, or the whole round when time ran out. */
  ms: number;
  hits: number;
  maxCombo: number;
}

export interface Fight {
  stop(): void;
}

/** Any landed punch: the kit's Heavy hit, then 0.6 s of slow motion as he reels. */
export const PUNCH_HIT: ImpactPreset = { ...HEAVY_HIT, slowMs: 600, slowRate: 0.3 };
/** A full pull (power MAX_POWER and up): 6 impact frames in a 500 ms freeze. */
export const MAX_PUNCH_HIT: ImpactPreset = {
  ...HEAVY_HIT,
  looks: ['black', 'white', 'ink', 'tint', 'white', 'black'],
  freezeMs: 500,
  slowMs: 600,
  slowRate: 0.3,
  punch: 0.16,
  shake: 24,
};
/** The K.O. blow: the kit's Finisher with 2 s of slow motion. */
export const KO_HIT: ImpactPreset = { ...FINISHER_HIT, slowMs: 2000 };

/** "ROUND 1" then "FIGHT!"; punches count from the bell. */
const INTRO_MS = 1300;
/** The fist's flight from release to contact: the smear. */
const FLIGHT_MS = 120;
/** After the freeze, the fist slides back to rest over this long. */
const RETURN_MS = 650;
/** The K.O.: Finisher freeze and slow motion, then he flies off, twinkles, and the banner lands. */
const KO_FLY_AT = KO_HIT.freezeMs + KO_HIT.slowMs;
const KO_FLY_MS = 800;
const KO_TWINKLE_AT = KO_FLY_AT + KO_FLY_MS;
const KO_BANNER_AT = KO_TWINKLE_AT + 450;
const KO_END_MS = KO_BANNER_AT + 1700;
const TIME_END_MS = 2200;
const TAUNT_EVERY_MS = 4500;
const TAUNT_SHOW_MS = 2300;
/** The sound word for each part he was hit on. */
const HIT_WORD: Record<Exclude<Zone, 'miss'>, string> = { head: 'バキッ', body: 'ドゴォッ', legs: 'ズドン' };

interface Floater {
  view: Container;
  /** Words run on real time, so they pop and stay readable through a freeze; sparks run on world time. */
  real: boolean;
  born: number;
  life: number;
  vx: number;
  vy: number;
  pop: number;
}

interface Puff {
  g: Graphics;
  born: number;
  life: number;
  vx: number;
  vy: number;
}

/** A black edge that closes in as the fist is pulled back, drawn once. */
function vignetteTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 40, 128, 128, 182);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return Texture.from(c);
}

/** A colour matrix that paints everything one colour, keeping its shape. */
function solidMatrix(colour: number): ColorMatrixFilter['matrix'] {
  const r = ((colour >> 16) & 0xff) / 255;
  const g = ((colour >> 8) & 0xff) / 255;
  const b = (colour & 0xff) / 255;
  return [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 1, 0];
}

/** A jagged line from (x, y) along angle a for length len, in `steps` kinks. */
function jagged(x: number, y: number, a: number, len: number, steps: number, wobble: number, squash = 1): number[] {
  const pts = [x, y];
  for (let i = 1; i <= steps; i++) {
    const r = (len * i) / steps;
    const aa = a + (Math.random() - 0.5) * wobble;
    pts.push(x + Math.cos(aa) * r, y + Math.sin(aa) * r * squash);
  }
  return pts;
}

export async function startFight(o: FightOptions): Promise<Fight> {
  const app = await getPixi();
  const { host, fighter, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const minSide = Math.min(W, H);
  const diag = Math.hypot(W, H);
  const colour = tierColour(o.tierLevel);
  const mult = tierMultiplier(o.tierLevel);

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout: the thug stands in the upper middle, the fist rests below him. ----
  const scale = Math.min((H * 0.44) / fighter.height, (W * 0.6) / fighter.width);
  const feetY = H * 0.6;
  const fistRest = { x: W / 2, y: H * 0.74 };
  const maxPull = Math.min(W * 0.34, H * 0.24);
  const fistR = minSide * 0.09;
  const headLocalY = fighter.zones.head.y;
  const headY = feetY - (fighter.height - headLocalY) * scale;
  /** How high on the thug a punch of this power lands: weak ones hit the legs, a full pull the head. */
  const reachY = (power: number) => lerp(feetY - 40 * scale, headY, clamp((power - MIN_POWER) / (MAX_POWER - MIN_POWER)));

  // ---- Layers ----
  // The camera's release punch-in zooms `cam`; the impact kit punches and shakes `scene` and its sheet inside it.
  const cam = new Container();
  const scene = new Container();
  const back = new Graphics();
  const floor = new Container();
  const dustLayer = new Container();
  const thugLayer = new Container();
  const fx = new Container();
  const fistLayer = new Container();
  // The pull's darkened edges, speed lines and white rim sit over the scene, under the words.
  const pullLayer = new Container();
  // Hit words sit outside the scene so its shockwave and ink filters never warp them.
  const words = new Container();
  const glass = new Graphics();
  const hud = new Container();
  scene.addChild(back, floor, dustLayer, thugLayer, fx, fistLayer);
  const impact = createImpact({ host, scene, W, H, sound });
  cam.addChild(scene, impact.layer);
  stage.addChild(cam, pullLayer, words, glass, hud);

  // A night street: dark wall, a lamp's pool of light, the ground line.
  back.rect(-W, -H, W * 3, H * 3).fill(0x0d0814);
  back.circle(W / 2, feetY - H * 0.18, H * 0.42).fill({ color: colour, alpha: 0.07 });
  back.circle(W / 2, feetY - H * 0.18, H * 0.26).fill({ color: 0xfff1c9, alpha: 0.05 });
  back.rect(-W, feetY, W * 3, H * 2).fill(0x171022);
  back.moveTo(-W, feetY).lineTo(W * 2, feetY).stroke({ width: 3, color: 0x2f2640 });
  back.ellipse(W / 2, feetY + 4, W * 0.36, 10).fill({ color: 0x000000, alpha: 0.4 });

  const body = new DeformBody(app, fighter);
  body.view.scale.set(scale);
  body.view.position.set(W / 2, feetY);
  thugLayer.addChild(body.view);
  const shadow = new Graphics().ellipse(0, 0, fighter.width * 0.45 * scale, 9).fill({ color: 0x000000, alpha: 0.5 });
  shadow.position.set(W / 2, feetY + 2);
  scene.addChildAt(shadow, 2);

  // Impact-frame silhouettes: the thug, bent as he is, and the fist, each in one colour over the kit's sheet.
  const silhouettes = new Container();
  const silThug = new Container();
  const silMesh = body.silhouette();
  silThug.addChild(silMesh);
  const silInk = new ColorMatrixFilter();
  silThug.filters = [silInk];
  const silArm = new Graphics();
  const silFist = new Graphics();
  silhouettes.addChild(silThug, silArm, silFist);
  silhouettes.visible = false;
  impact.layer.addChild(silhouettes);

  // Speech bubble for taunts.
  const bubble = new Container();
  const bubbleBg = new Graphics();
  const bubbleText = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: Math.min(W * 0.045, 18), fill: 0x111111, fontWeight: '900' } });
  bubbleText.anchor.set(0.5);
  bubble.addChild(bubbleBg, bubbleText);
  bubble.visible = false;
  fx.addChild(bubble);
  const say = (text: string) => {
    bubbleText.text = text;
    const bw = bubbleText.width + 26;
    const bh = bubbleText.height + 16;
    bubbleBg
      .clear()
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2)
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      // The tail points left; the bubble is mirrored to point right.
      .poly([-bw / 2 + 2, -6, -bw / 2 + 2, 6, -bw / 2 - 14, 4])
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      .rect(-bw / 2 + 1, -5, 4, 10)
      .fill(0xffffff);
    bubble.visible = true;
  };

  // Arm and fist, drawn fresh every frame; the smear and recharge ring under them.
  const ring = new Graphics();
  const smear = new Graphics();
  const arm = new Graphics();
  const fist = new Graphics();
  const guide = new Graphics();
  fistLayer.addChild(ring, guide, smear, arm, fist);

  /** Draws the arm and fist; with `ink`, as a flat one-colour silhouette for an impact frame. */
  const paintFist = (armG: Graphics, fistG: Graphics, x: number, y: number, s: number, tilt: number, ink?: number, rim = 0) => {
    const r = fistR * s;
    armG.clear();
    // The sleeve runs from the bottom of the screen to the wrist, thinning towards it.
    const bx = W / 2 + (x - W / 2) * 0.35;
    const ang = Math.atan2(y - (H + 40), x - bx);
    const nx = Math.cos(ang + Math.PI / 2);
    const ny = Math.sin(ang + Math.PI / 2);
    const w0 = fistR * 1.3;
    const w1 = r * 0.75;
    const sleeve = [bx + nx * w0, H + 40 + ny * w0, x + nx * w1, y + ny * w1, x - nx * w1, y - ny * w1, bx - nx * w0, H + 40 - ny * w0];
    fistG.clear();
    fistG.position.set(x, y);
    fistG.rotation = tilt;
    if (ink !== undefined) {
      armG.poly(sleeve).fill(ink);
      fistG.roundRect(-r * 1.05, -r * 0.95, r * 2.1, r * 1.9, r * 0.55).fill(ink);
      return;
    }
    armG.poly(sleeve).fill(0x2a2236).stroke({ width: 3, color: 0x000000 });
    // A full pull's white rim: the fist glows hot at the edge of its power.
    if (rim > 0) fistG.roundRect(-r * 1.25, -r * 1.12, r * 2.5, r * 2.24, r * 0.7).stroke({ width: 5, color: 0xffffff, alpha: rim });
    fistG.roundRect(-r, -r * 0.9, r * 2, r * 1.8, r * 0.55).fill(0xe7b088).stroke({ width: 4, color: 0x000000 });
    // Taped knuckles in the streak tier's colour.
    fistG.roundRect(-r * 1.02, -r * 0.92, r * 2.04, r * 0.62, r * 0.3).fill(colour).stroke({ width: 3, color: 0x000000 });
    for (let i = 1; i < 4; i++) fistG.moveTo(-r + (2 * r * i) / 4, -r * 0.3).lineTo(-r + (2 * r * i) / 4, r * 0.2).stroke({ width: 3, color: 0x000000 });
    fistG.roundRect(-r * 0.7, r * 0.25, r * 1.2, r * 0.42, r * 0.2).fill(0xd99c76).stroke({ width: 3, color: 0x000000 });
  };

  // ---- The pull's screen effects ----
  const vignetteTex = vignetteTexture();
  const vignette = new Sprite(vignetteTex);
  vignette.width = W;
  vignette.height = H;
  vignette.alpha = 0;
  const pullLines = new Graphics();
  const rim = new Graphics();
  pullLayer.addChild(vignette, pullLines, rim);
  let pullLook = 0;
  let pullLinesSlot = -1;

  // ---- HUD: health bar, timer, combo, tier power ----
  const hpBack = new Graphics();
  const hpLag = new Graphics();
  const hpFront = new Graphics();
  const barX = 16;
  const barY = Math.max(16, 12);
  const barW = W - 32;
  const barH = 18;
  hpBack.roundRect(barX - 3, barY - 3, barW + 6, barH + 6, 6).fill(0x000000).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
  const nameText = new Text({ text: fighter.name.toUpperCase(), style: { fontFamily: HEAVY, fontSize: 13, fontStyle: 'italic', fill: 0xffffff, fontWeight: '900' } });
  nameText.position.set(barX, barY + barH + 6);
  const timerText = bigText('40', Math.min(W * 0.09, 36), 0xffffff, 0x000000, 5);
  timerText.position.set(W / 2, barY + barH + 46);
  const hudBottom = barY + barH + 66;
  const powerText = new Text({
    text: `${o.tierName.toUpperCase()} POWER ×${mult.toFixed(2)}`,
    style: { fontFamily: HEAVY, fontSize: 12, fontStyle: 'italic', fill: colour, fontWeight: '900', stroke: { color: 0x000000, width: 3 } },
  });
  powerText.anchor.set(1, 0);
  powerText.position.set(W - barX, barY + barH + 6);
  const comboNum = bigText('', Math.min(W * 0.08, 32), 0xffe14d, 0x000000, 5);
  const comboLabel = bigText('COMBO', Math.min(W * 0.038, 15), 0xffffff, 0x000000, 3);
  const combo = new Container();
  combo.addChild(comboNum, comboLabel);
  comboLabel.position.set(0, Math.min(W * 0.06, 24));
  // Anchored at its right edge so a long count and its pop grow into the screen, never off it.
  comboNum.anchor.set(1, 0.5);
  comboLabel.anchor.set(1, 0.5);
  // In the bottom corner, clear of the HUD, the damage number's stack over his head and the fist's ring.
  combo.position.set(W - 16, H - 96);
  combo.rotation = 0.06;
  combo.visible = false;
  hud.addChild(hpBack, hpLag, hpFront, nameText, timerText, powerText, combo);

  // ---- State ----
  type Phase = 'intro' | 'fighting' | 'ko' | 'time';
  let phase: Phase = 'intro';
  let hp = THUG_HP;
  let lagHp = THUG_HP;
  let lagHoldUntil = 0;
  let comboCount = 0;
  let maxCombo = 0;
  let lastHitAt = -Infinity;
  let hits = 0;
  let punches = 0;
  let fightStart = 0;
  let koAt = 0;
  let koMs = 0;
  let timeUpAt = 0;
  let world = 0;
  /** Real seconds since the fight started. */
  let realT = 0;
  let swayPhase = 0;
  let nextTauntAt = INTRO_MS + 2500;
  let tauntUntil = 0;
  let tauntIndex = 0;
  let thugX = W / 2;
  let thugY = feetY;
  let thugRot = 0;
  let thugScale = 1;
  let koDir = { x: 0, y: -1 };
  let koFrom = { x: W / 2, y: feetY };
  let ended = false;
  let wasReady = false;
  const floaters: Floater[] = [];
  const puffs: Puff[] = [];
  const lock = new FistLock();
  let rumble: Loop | null = null;

  // After a hit he slides back along the ground (slide, in pixels, and depth, 0 to 1) and staggers.
  let slide = 0;
  let slideV = 0;
  let depth = 0;
  let staggerAt = -Infinity;
  let staggerAmp = 0;
  let staggerSide = 1;
  let nextDustAt = 0;

  // Fist: resting, pulled back by a finger, flying, or returning.
  let drag: { id: number; x0: number; y0: number; dx: number; dy: number } | null = null;
  let flight: { punch: Punch; from: { x: number; y: number }; to: { x: number; y: number }; start: number; ms: number } | null = null;
  let recoil: { from: { x: number; y: number }; start: number } | null = null;
  // The release's camera punch-in, toward his head.
  let camPunchAt = -Infinity;

  // Per-frame screen effects.
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number; ring: Graphics; x: number; y: number; big: boolean }[] = [];
  const lines: { g: Graphics; start: number; ms: number; x: number; y: number; slot: number }[] = [];
  /** Floor cracks; the K.O. blow's stay until the end. */
  const cracks: { g: Graphics; born: number; keep: boolean }[] = [];
  const koZoom = new ZoomBlurFilter({ strength: 0, center: { x: W / 2, y: feetY - 150 * scale }, innerRadius: 40 });

  const report = (now: number) => {
    host.dataset.state = ended ? 'over' : phase;
    host.dataset.hp = String(Math.max(0, hp));
    host.dataset.combo = String(comboCount);
    host.dataset.hits = String(hits);
    host.dataset.punches = String(punches);
    host.dataset.distortion = body.distortion.toFixed(2);
    host.dataset.fistX = String(Math.round(fistRest.x));
    host.dataset.fistY = String(Math.round(fistRest.y));
    host.dataset.maxPull = String(Math.round(maxPull));
    host.dataset.headX = String(Math.round(thugX));
    host.dataset.headY = String(Math.round(headY));
    host.dataset.feetY = String(Math.round(feetY));
    host.dataset.locked = lock.ready(now) ? '0' : '1';
    host.dataset.charge = lock.charge(now).toFixed(2);
    host.dataset.ready = String(phase === 'fighting' && lock.ready(now) && !flight && !recoil && !drag);
  };

  // ---- Effects spawned by a hit ----
  const floatText = (text: string, size: number, fill: number, x: number, y: number, life: number, vy = -90, family = HEAVY, pop = 1.8, stroke = 0x000000) => {
    const t = bigText(text, size, fill, stroke, size * 0.14, family);
    const view = new Container();
    view.addChild(t);
    // Room for the pop's first, larger size too, so a word starting near an edge is never cut off.
    const half = (t.width / 2) * Math.min(pop, 1.3) + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    floaters.push({ view, real: true, born: realT, life, vx: (Math.random() - 0.5) * 40, vy, pop });
    return t.width;
  };

  const sparks = (x: number, y: number, n: number, big: boolean) => {
    const g = new Graphics();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const r1 = minSide * (big ? 0.26 : 0.18) * (0.6 + Math.random() * 0.6);
      // Thin wedges: wide ones at the KO's count merge into a white disc that hides his face.
      const w = 0.06;
      g.poly([Math.cos(a - w) * 8, Math.sin(a - w) * 8, Math.cos(a) * r1, Math.sin(a) * r1, Math.cos(a + w) * 8, Math.sin(a + w) * 8]).fill(i % 3 ? 0xffffff : 0xffe14d);
    }
    g.circle(0, 0, minSide * (big ? 0.035 : 0.025)).fill(0xffffff);
    const view = new Container();
    view.addChild(g);
    view.position.set(x, y);
    fx.addChild(view);
    floaters.push({ view, born: world, life: 0.22, vx: 0, vy: 0, pop: 0.6, real: false });
  };

  const shockwave = (x: number, y: number, big: boolean) => {
    const f = new ShockwaveFilter({ center: { x, y }, amplitude: big ? 46 : 32, wavelength: big ? 200 : 150, speed: big ? 1300 : 1000, brightness: 1.25, radius: -1, time: 0 });
    const g = new Graphics();
    fx.addChild(g);
    shockwaves.push({ f, start: world, ms: big ? 0.9 : 0.65, ring: g, x, y, big });
  };

  const speedLines = (x: number, y: number, ms: number) => {
    const g = new Graphics();
    fx.addChildAt(g, 0);
    lines.push({ g, start: world, ms, x, y, slot: -1 });
  };

  /** Cracks torn into the floor around his feet, as wide as the hit was hard. */
  const floorCracks = (x: number, power: number, keep = false) => {
    const g = new Graphics();
    const n = 4 + Math.round(3 * power);
    const reach = W * (0.16 + 0.2 * power);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const len = reach * (0.5 + Math.random() * 0.6);
      const pts = jagged(x, feetY + 6, a, len, 4, 0.3, 0.32);
      g.poly(pts, false).stroke({ width: 5, color: 0x040208, cap: 'round', join: 'round' });
      g.poly(pts.map((v, k) => (k % 2 ? v + 2 : v)), false).stroke({ width: 1.2, color: 0x4a3f63, alpha: 0.9 });
      // A fork off the middle of every other crack.
      if (i % 2 === 0) {
        const mx = pts[6]!;
        const my = pts[7]!;
        g.poly(jagged(mx, my, a + (Math.random() < 0.5 ? 0.7 : -0.7), len * 0.4, 3, 0.3, 0.32), false).stroke({ width: 2.5, color: 0x040208, cap: 'round' });
      }
    }
    g.ellipse(x, feetY + 6, reach * 0.22, reach * 0.06).fill({ color: 0x000000, alpha: 0.45 });
    floor.addChild(g);
    cracks.push({ g, born: world, keep });
  };

  const dust = (x: number, y: number, vx: number, big = 1) => {
    const g = new Graphics();
    const r = minSide * (0.025 + Math.random() * 0.02) * big;
    g.circle(0, 0, r).fill({ color: 0xb9aec9, alpha: 0.55 });
    g.circle(r * 0.4, -r * 0.3, r * 0.6).fill({ color: 0xe2daee, alpha: 0.35 });
    g.position.set(x, y);
    dustLayer.addChild(g);
    puffs.push({ g, born: world, life: 0.7 + Math.random() * 0.4, vx, vy: -20 - Math.random() * 30 });
  };

  /** Glass cracks across the whole screen from the K.O. blow. */
  const screenCracks = (x: number, y: number) => {
    glass.clear();
    const n = 9 + Math.floor(Math.random() * 3);
    const rays: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      // Uneven lengths and kinks, so it reads as broken glass rather than a web.
      rays.push(jagged(x, y, a, diag * (0.45 + Math.random() * 0.7), 6 + Math.floor(Math.random() * 4), 0.3));
    }
    const strokeBoth = (pts: number[], w: number) => {
      glass.poly(pts, false).stroke({ width: w + 3, color: 0x000000, alpha: 0.45, join: 'round' });
      glass.poly(pts, false).stroke({ width: w, color: 0xffffff, alpha: 0.9, join: 'round' });
    };
    for (const r of rays) strokeBoth(r, 2);
    // Short broken bridges between some neighbouring rays, near the hit, where a pane shatters most.
    for (let i = 0; i < n; i++) {
      const a = rays[i]!;
      const b = rays[(i + 1) % n]!;
      for (let k = 1; k < 4; k++) {
        if (Math.random() < 0.45) continue;
        const ka = Math.min(k + Math.floor(Math.random() * 2), a.length / 2 - 1);
        const kb = Math.min(k + Math.floor(Math.random() * 2), b.length / 2 - 1);
        const mx = (a[ka * 2]! + b[kb * 2]!) / 2 + (Math.random() - 0.5) * 20;
        const my = (a[ka * 2 + 1]! + b[kb * 2 + 1]!) / 2 + (Math.random() - 0.5) * 20;
        strokeBoth([a[ka * 2]!, a[ka * 2 + 1]!, mx, my, b[kb * 2]!, b[kb * 2 + 1]!], 1.5);
      }
    }
    glass.circle(x, y, minSide * 0.03).fill({ color: 0xffffff, alpha: 0.9 });
  };

  const land = (p: Punch, at: { x: number; y: number }, now: number) => {
    punches++;
    // Hit test against the thug where he stands now, in his drawing's units.
    const s = scale * thugScale;
    const lx = (at.x - thugX) / s + fighter.width / 2;
    const ly = fighter.height - (thugY - at.y) / s;
    const { head, body: torso, legs } = fighter.zones;
    let zone: Zone = 'miss';
    if (Math.hypot(lx - head.x, ly - head.y) <= head.r) zone = 'head';
    else if (lx >= torso.x && lx <= torso.x + torso.w && ly >= torso.y && ly <= torso.y + torso.h) zone = 'body';
    else if (lx >= legs.x && lx <= legs.x + legs.w && ly >= legs.y && ly <= legs.y + legs.h) zone = 'legs';

    if (zone === 'miss') {
      comboCount = 0;
      combo.visible = false;
      floatText('WHIFF', minSide * 0.08, 0x9a90ad, at.x, at.y, 0.6, -40);
      sound.layer([{ cue: 'whiff', at: 0 }]);
      host.dataset.last = 'miss';
      return;
    }

    comboCount = now - lastHitAt <= COMBO_WINDOW_MS ? comboCount + 1 : 1;
    lastHitAt = now;
    maxCombo = Math.max(maxCombo, comboCount);
    hits++;
    const dmg = damageFor({ power: p.power, zone, combo: comboCount, tierLevel: o.tierLevel });
    hp -= dmg;
    lagHoldUntil = now + 600;
    const max = p.power >= MAX_POWER;
    const ko = hp <= 0;
    const force = ko ? 1.6 : (0.45 + 0.65 * p.power) * (max ? 1.35 : 1) * (zone === 'head' ? 1.1 : 1);

    body.punch({ x: lx, y: ly, dir: p.dir, force, depth: 1.6 }, now);
    const preset = ko ? KO_HIT : max ? MAX_PUNCH_HIT : PUNCH_HIT;
    impact.hit(preset, { at, tint: colour });
    // He stays hurt through the freeze, the slow motion and the stagger, so no taunt cuts in.
    if (!ko) body.setMood('hurt', now + preset.freezeMs + preset.slowMs + 700);
    sparks(at.x, at.y, ko ? 26 : 18, max || ko);
    shockwave(at.x, at.y, max || ko);
    speedLines(at.x, at.y, ko ? 0.35 : 0.3);
    floorCracks(thugX, ko ? 1.2 : max ? 1 : 0.4 + 0.5 * p.power, ko);
    // He slides back along the ground, more the harder the hit, and staggers when he stops.
    slideV = (p.dir.x || (Math.random() < 0.5 ? -0.3 : 0.3)) * W * (0.6 + 0.9 * p.power);
    depth = Math.max(depth, 0.5 + 0.5 * p.power);
    staggerAt = world;
    staggerAmp = 0.08 + 0.14 * p.power;
    staggerSide = p.dir.x >= 0 ? 1 : -1;
    for (let i = 0; i < 6; i++) dust(thugX + (Math.random() - 0.5) * fighter.width * scale * 0.8, feetY, -slideV * 0.3 + (Math.random() - 0.5) * 120, 1.4);

    if (ko) {
      // The finishing blow's number plays alone in the slow motion, not under a pile of earlier ones.
      for (let i = floaters.length - 1; i >= 0; i--) {
        if (floaters[i]!.view.parent !== words) continue;
        floaters[i]!.view.destroy({ children: true });
        floaters.splice(i, 1);
      }
      combo.visible = false;
    }
    const size = minSide * (0.09 + Math.min(0.09, dmg / 2500));
    const fill = dmg >= 250 ? 0xff2b2b : dmg >= 120 ? 0xffe14d : 0xffffff;
    // The K.O. blow's number and word stay up through its slow motion.
    const life = ko ? 2.6 : 1.1;
    // Words drift slowly: they play on real time through the freeze, and a fast rise would carry them into the timer.
    // A head hit lands close under the HUD, so the stack starts low enough that the number's pop and its rise
    // over its whole life stay below the timer.
    const numY = Math.max(at.y - 20, hudBottom + size * 0.6 + 25 * life);
    const numW = floatText(String(dmg), size, fill, at.x, numY, life, -25);
    // HEAD! and MAX! stack in a column on the roomier side of the number, below the timer,
    // spaced for the number's pop so the three never cover one another.
    const side = at.x < W / 2 ? 1 : -1;
    const colX = (wordW: number) => at.x + side * (numW * 0.85 + wordW / 2);
    const headSize = minSide * 0.055;
    const maxSize = minSide * 0.075;
    if (zone === 'head') floatText('HEAD!', headSize, 0xffffff, colX(headSize * 3.4), numY - size * 0.35, 0.9, -25, HEAVY, 1.2);
    if (max) floatText('MAX!', maxSize, colour, colX(maxSize * 2.8), numY + size * 0.45, 1, -20, HEAVY, 1.2);
    // The big sound word, across his body below the number and its column, so none of them cover another.
    const wordSize = minSide * (max || ko ? 0.17 : 0.13);
    floatText(HIT_WORD[zone], wordSize, 0xffffff, at.x - side * W * 0.08, numY + 20 + size * 0.6 + wordSize * 0.9, life + 0.2, -20, JAPANESE, 2.6, 0xff2b2b);
    if (comboCount >= 2 && !ko) {
      combo.visible = true;
      comboNum.text = `${comboCount} HITS`;
      comboNum.style.fill = comboCount >= 6 ? 0xff2b2b : comboCount >= 3 ? 0xff8a1f : 0xffe14d;
      combo.scale.set(1.3);
    }
    host.dataset.last = `${zone}:${dmg}`;

    const cues: { cue: Cue; at: number }[] = [
      { cue: max || ko ? 'smash' : 'punch', at: 0 },
      { cue: 'sub-boom', at: 0 },
    ];
    if (zone === 'head') cues.push({ cue: 'crack', at: 0 });
    if (comboCount >= 3) cues.push({ cue: 'don', at: 60 });
    if (ko) {
      phase = 'ko';
      koAt = now;
      koMs = now - fightStart;
      koDir = { x: p.dir.x, y: p.dir.y };
      body.limp = true;
      body.setMood('ko');
      drag = null;
      bubble.visible = false;
      screenCracks(at.x, at.y);
      cues.push({ cue: 'shatter', at: 0 }, { cue: 'ko', at: KO_HIT.freezeMs }, { cue: 'kiran', at: KO_TWINKLE_AT });
      // The kit's Finisher boom plays from its hit(); the rest of the K.O. layers on top of it.
      sound.layer(cues);
      host.dataset.koMs = String(Math.round(koMs));
    } else {
      sound.layer(cues);
    }
  };

  // ---- Input: drag back from the fist, release to punch ----
  const toLocal = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const endRumble = () => {
    rumble?.stop();
    rumble = null;
  };
  const onDown = (e: PointerEvent) => {
    // One punch at a time: while the fist recharges a pull does nothing.
    if (phase !== 'fighting' || flight || recoil || drag || !lock.ready(performance.now())) return;
    const p = toLocal(e);
    // Anywhere below the thug's feet grabs the fist, so a thumb need not find it exactly.
    if (p.y < feetY) return;
    drag = { id: e.pointerId, x0: p.x, y0: p.y, dx: 0, dy: 0 };
    rumble = sound.pullRumble();
    host.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = toLocal(e);
    let dx = p.x - drag.x0;
    let dy = p.y - drag.y0;
    const len = Math.hypot(dx, dy);
    if (len > maxPull) {
      dx *= maxPull / len;
      dy *= maxPull / len;
    }
    drag.dx = dx;
    drag.dy = dy;
  };
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    onMove(e);
    const { dx, dy } = drag;
    drag = null;
    endRumble();
    const now = performance.now();
    const punch = punchFromDrag(dx, dy, maxPull);
    const from = { x: fistRest.x + dx, y: fistRest.y + dy };
    // A fumble throws nothing, so it does not lock the fist.
    if (!punch || phase !== 'fighting' || !lock.release(now)) {
      recoil = { from, start: now };
      return;
    }
    const ty = reachY(punch.power);
    const t = (from.y - ty) / -punch.dir.y;
    const to = { x: from.x + punch.dir.x * t, y: ty };
    flight = { punch, from, to, start: now, ms: FLIGHT_MS };
    camPunchAt = now;
    sound.layer([{ cue: 'whoosh', at: 0 }]);
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  // ---- Frame ----
  const t0 = performance.now();
  let last = t0;
  let raf = 0;

  const frame = () => {
    const now = performance.now();
    const t = now - t0;
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // A punch that reaches him this frame lands before the impact kit steps, so its first impact frame is this frame.
    if (flight && now - flight.start >= flight.ms) {
      const f = flight;
      flight = null;
      land(f.punch, f.to, now);
      recoil = { from: f.to, start: now };
    }
    const step = impact.update(now);
    const dt = Math.min(0.05, step.worldMs / 1000);
    world += dt;
    realT += realDt;
    const frozen = impact.frozen();
    const filters: Filter[] = [];

    // Intro.
    if (phase === 'intro') {
      if (!intro.started) {
        intro.started = true;
        intro.round.visible = true;
      }
      const p = t / INTRO_MS;
      intro.round.scale.set(lerp(2, 1, easeOutBack(clamp(p * 3))));
      intro.round.alpha = p < 0.6 ? 1 : 0;
      if (p >= 0.62 && !intro.fightShown) {
        intro.fightShown = true;
        intro.fight.visible = true;
        sound.layer([{ cue: 'bell', at: 0 }]);
      }
      if (intro.fightShown) intro.fight.scale.set(lerp(2.6, 1, easeOutBack(clamp((p - 0.62) / 0.2))));
      if (t >= INTRO_MS) {
        phase = 'fighting';
        fightStart = now;
        intro.fight.visible = false;
        intro.round.visible = false;
      }
    }

    // Round timer.
    if (phase === 'fighting') {
      const left = Math.max(0, ROUND_MS - (now - fightStart));
      timerText.text = String(Math.ceil(left / 1000));
      timerText.style.fill = left < 10_000 ? 0xff2e4d : 0xffffff;
      if (left <= 0 && !flight) {
        phase = 'time';
        timeUpAt = now;
        drag = null;
        recoil = null;
        endRumble();
        timeBanner.visible = true;
        say(fighter.winLine);
        tauntUntil = Infinity;
        sound.play([{ cue: 'bell', at: 0 }]);
      }
    }

    // Fist: flying, returning, pulled or resting.
    let fx0 = fistRest.x;
    let fy0 = fistRest.y;
    let fs = 1;
    let tilt = 0;
    let fistRim = 0;
    smear.clear();
    if (flight) {
      const p = clamp((now - flight.start) / flight.ms);
      // Near full speed from the start, so the smear stretches the whole way.
      const e = p ** 1.3;
      fx0 = lerp(flight.from.x, flight.to.x, e);
      fy0 = lerp(flight.from.y, flight.to.y, e);
      fs = lerp(1, 0.62, e);
      tilt = Math.atan2(flight.punch.dir.y, flight.punch.dir.x) + Math.PI / 2;
      // The smear: a streak from where it left to where it is, and fading ghosts of the fist along it.
      const nx = -flight.punch.dir.y;
      const ny = flight.punch.dir.x;
      const w = fistR * fs * 0.9;
      smear.poly([flight.from.x + nx * fistR * 0.5, flight.from.y + ny * fistR * 0.5, fx0 + nx * w, fy0 + ny * w, fx0 - nx * w, fy0 - ny * w, flight.from.x - nx * fistR * 0.5, flight.from.y - ny * fistR * 0.5]).fill({ color: 0xffffff, alpha: 0.55 });
      for (let i = 1; i <= 4; i++) {
        const q = e * (1 - i * 0.2);
        smear.circle(lerp(flight.from.x, flight.to.x, q), lerp(flight.from.y, flight.to.y, q), fistR * lerp(1, 0.62, q)).fill({ color: 0xe7b088, alpha: 0.6 - i * 0.1 });
      }
    } else if (recoil) {
      // The fist holds on the thug through the freeze, then slides back to rest.
      if (frozen) recoil.start = now;
      const p = clamp((now - recoil.start) / RETURN_MS);
      const q = easeOut(p);
      fx0 = lerp(recoil.from.x, fistRest.x, q);
      fy0 = lerp(recoil.from.y, fistRest.y, q);
      fs = lerp(0.62, 1, q);
      if (p >= 1) recoil = null;
    } else if (drag) {
      fx0 = fistRest.x + drag.dx;
      fy0 = fistRest.y + drag.dy;
      tilt = Math.atan2(-drag.dy, -drag.dx) + Math.PI / 2;
    }

    // The pull: edges darken, a rumble rises and speed lines close in the further back; a full pull trembles.
    const pullPunch = drag ? punchFromDrag(drag.dx, drag.dy, maxPull) : null;
    const pullPower = drag ? clamp(Math.hypot(drag.dx, drag.dy) / maxPull) : 0;
    const full = !!pullPunch && pullPunch.power >= MAX_POWER;
    pullLook = lerp(pullLook, pullPower, 1 - Math.exp(-realDt * (drag ? 18 : 8)));
    rumble?.set(pullPower);
    vignette.alpha = 0.9 * pullLook;
    vignette.visible = pullLook > 0.01;
    if (full) {
      fx0 += (Math.random() - 0.5) * 7;
      fy0 += (Math.random() - 0.5) * 7;
      fistRim = 0.7 + 0.3 * Math.random();
      impact.shake(2.5);
    }
    rim.clear();
    if (full) rim.rect(3, 3, W - 6, H - 6).stroke({ width: 6, color: 0xffffff, alpha: 0.5 + 0.4 * Math.random() });
    const lineSlot = Math.floor(now / 50);
    if (pullLook < 0.05) {
      pullLines.clear();
      pullLinesSlot = -1;
    } else if (lineSlot !== pullLinesSlot) {
      pullLinesSlot = lineSlot;
      pullLines.clear();
      const cx = W / 2;
      const cy = headY;
      const inner = lerp(diag * 0.62, minSide * 0.3, pullLook);
      const n = Math.round(18 + 34 * pullLook);
      for (let j = 0; j < n; j++) {
        const a = Math.random() * Math.PI * 2;
        const r0 = inner * (1 + Math.random() * 0.25);
        const w = 0.004 + Math.random() * 0.01;
        pullLines.poly([cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a - w) * diag, cy + Math.sin(a - w) * diag, cx + Math.cos(a + w) * diag, cy + Math.sin(a + w) * diag]).fill(0xffffff);
      }
    }
    pullLines.alpha = 0.15 + 0.55 * pullLook;

    if (phase === 'ko' || phase === 'time') fistLayer.alpha = Math.max(0, fistLayer.alpha - realDt * 3);
    paintFist(arm, fist, fx0, fy0, fs, Math.hypot(drag?.dx ?? 0, drag?.dy ?? 0) > 4 || flight ? tilt : 0, undefined, fistRim);

    // The recharge ring: empty at the release, filling until the fist is ready, then a flash.
    const charge = lock.charge(now);
    const ready = lock.ready(now);
    ring.clear();
    if (phase === 'fighting' || phase === 'intro') {
      const rr = fistR * 1.55;
      ring.circle(fistRest.x, fistRest.y, rr).stroke({ width: 8, color: 0x000000, alpha: 0.55 });
      if (!ready) {
        // moveTo starts a fresh path: without it the arc joins on to the last point drawn.
        ring.moveTo(fistRest.x, fistRest.y - rr).arc(fistRest.x, fistRest.y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge).stroke({ width: 6, color: colour, cap: 'round' });
      } else {
        ring.circle(fistRest.x, fistRest.y, rr).stroke({ width: 4, color: colour, alpha: 0.6 });
      }
    }
    if (ready && !wasReady && phase === 'fighting' && punches > 0) {
      sound.layer([{ cue: 'ping', at: 0 }]);
      readyFlashAt = now;
    }
    wasReady = ready;
    if (now - readyFlashAt < 300) {
      const q = (now - readyFlashAt) / 300;
      ring.circle(fistRest.x, fistRest.y, fistR * (1.55 + 0.6 * q)).stroke({ width: 6 * (1 - q), color: 0xffffff, alpha: 1 - q });
    }
    // A locked fist sits dimmed while it waits.
    if (phase === 'fighting') {
      const dim = !ready && !flight && !recoil ? 0.55 : 1;
      arm.alpha = dim;
      fist.alpha = dim;
    }

    // Aim guide while pulling: where the punch will land and how hard.
    guide.clear();
    if (drag) {
      const from = { x: fistRest.x + drag.dx, y: fistRest.y + drag.dy };
      if (pullPunch) {
        const ty = reachY(pullPunch.power);
        const tt = (from.y - ty) / -pullPunch.dir.y;
        const tx = from.x + pullPunch.dir.x * tt;
        const hot = full ? 0xff2b2b : pullPunch.power > 0.6 ? 0xffb020 : 0xffffff;
        for (let i = 1; i <= 9; i++) {
          const q = i / 10;
          guide.circle(lerp(from.x, tx, q), lerp(from.y, ty, q), 3 + q * 2).fill({ color: hot, alpha: 0.85 });
        }
        guide.circle(tx, ty, 16).stroke({ width: 4, color: hot }).moveTo(tx - 24, ty).lineTo(tx + 24, ty).moveTo(tx, ty - 24).lineTo(tx, ty + 24).stroke({ width: 3, color: hot });
        guide.moveTo(from.x, from.y - fistR * 1.6).arc(from.x, from.y, fistR * 1.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pullPunch.power).stroke({ width: 7, color: hot, cap: 'round' });
      }
      host.dataset.power = pullPunch ? pullPunch.power.toFixed(2) : '0';
    }

    // The release's camera punch-in toward his head: in over the fist's flight, out after the freeze.
    {
      const k = now - camPunchAt;
      let z = 0;
      if (k >= 0 && k < FLIGHT_MS) z = 0.1 * easeOut(k / FLIGHT_MS);
      else if (k >= FLIGHT_MS) z = frozen ? 0.1 : 0.1 * (1 - easeOut(clamp((k - FLIGHT_MS - 500) / 500)));
      cam.pivot.set(W / 2, headY);
      cam.position.set(W / 2, headY);
      cam.scale.set(1 + z);
    }

    // The thug: sway, breathe, slide back and stagger after a hit; or fly away after the KO.
    const hurtSpeed = 0.9 + 1.4 * (1 - Math.max(0, hp) / THUG_HP);
    let stagger = 0;
    if (phase !== 'ko') {
      swayPhase += dt * hurtSpeed;
      // The slide runs out fast, then he drifts back to his spot; the depth (pushed away from you) eases off.
      slide += slideV * dt;
      slideV *= Math.exp(-6 * dt);
      slide *= Math.exp(-0.9 * dt);
      depth *= Math.exp(-1.6 * dt);
      const sway = W * 0.17 * Math.sin(swayPhase) + W * 0.04 * Math.sin(swayPhase * 2.7);
      thugX = clamp(W / 2 + sway + slide, W * 0.16, W * 0.84);
      thugY = feetY - H * 0.05 * depth;
      thugScale = 1 - 0.14 * depth;
      const sa = world - staggerAt;
      if (sa >= 0 && sa < 2.5) stagger = staggerSide * staggerAmp * Math.sin(sa * 11) * Math.exp(-sa * 2.2) - staggerSide * staggerAmp * 0.6 * Math.exp(-sa * 3);
      thugRot = stagger;
      // Dust trails behind his feet while he is still sliding.
      if (Math.abs(slideV) > W * 0.08 && world >= nextDustAt) {
        nextDustAt = world + 0.04;
        const hw = fighter.width * scale * 0.28 * thugScale;
        dust(thugX - hw, thugY, -slideV * 0.2);
        dust(thugX + hw, thugY, -slideV * 0.2);
      }
    } else {
      const k = now - koAt;
      const reelP = clamp((k - KO_HIT.freezeMs) / KO_HIT.slowMs);
      const flyP = clamp((k - KO_FLY_AT) / KO_FLY_MS);
      if (k < KO_FLY_AT) {
        // The slow-motion reel: pushed back off his feet, a little at a time.
        thugX += koDir.x * dt * 160;
        thugY = feetY - H * 0.05 * depth - easeOut(reelP) * H * 0.04;
        thugRot = (koDir.x >= 0 ? 1 : -1) * 0.35 * easeOut(reelP);
        koFrom = { x: thugX, y: thugY };
        if (impact.slowed() && world >= nextDustAt) {
          nextDustAt = world + 0.05;
          dust(thugX, feetY, -koDir.x * 60, 1.3);
        }
      } else {
        // Then he flies far off, up and away, spinning down to a point.
        const side = koDir.x >= 0 ? 1 : -1;
        // Toward the far distance above the street, below the health bar and timer.
        const tx = W / 2 + side * W * 0.3;
        const ty = H * 0.27;
        const e = easeOut(flyP);
        thugX = lerp(koFrom.x, tx, e);
        thugY = lerp(koFrom.y, ty, e) - Math.sin(flyP * Math.PI) * H * 0.08;
        thugRot = side * (0.35 + 9 * e);
      }
      thugScale = (1 - 0.14 * depth) * (1 - 0.985 * flyP ** 0.7);
      if (impact.slowed()) {
        koZoom.strength = 0.25 * Math.sin(reelP * Math.PI);
        koZoom.center = { x: thugX, y: thugY - 150 * scale };
        filters.push(koZoom);
      }
      // The twinkle where he vanished.
      const tw = k - KO_TWINKLE_AT;
      twinkle.visible = tw >= 0 && tw < 700;
      if (twinkle.visible) {
        const q = tw / 700;
        twinkle.position.set(thugX, thugY - 20);
        twinkle.scale.set(Math.sin(q * Math.PI) * 1.4);
        twinkle.rotation = q * 1.5;
      }
      body.view.visible = flyP < 1;
    }
    const breathe = phase === 'ko' ? 0 : 0.015 * Math.sin(world * 2.4);
    body.update(dt, now, breathe);
    body.view.position.set(thugX, thugY);
    body.view.rotation = thugRot;
    body.view.scale.set(scale * thugScale);
    shadow.x = thugX;
    shadow.scale.set(thugScale);
    shadow.alpha = phase === 'ko' ? 1 - clamp((now - koAt - KO_FLY_AT) / 200) : 1;

    // Taunts while he stands.
    if (phase === 'fighting' && world * 1000 >= nextTauntAt && body.currentMood === 'idle') {
      say(fighter.taunts[tauntIndex++ % fighter.taunts.length]!);
      tauntUntil = world * 1000 + TAUNT_SHOW_MS;
      nextTauntAt = world * 1000 + TAUNT_EVERY_MS;
    }
    if (bubble.visible && (world * 1000 > tauntUntil || body.currentMood === 'hurt')) bubble.visible = false;
    // The bubble sits beside his head, towards the middle of the screen, clear of the timer above.
    const bubbleSide = thugX < W / 2 ? 1 : -1;
    const bubbleHalf = bubbleText.width / 2 + 13;
    bubbleBg.scale.x = bubbleSide;
    bubble.position.set(
      clamp(thugX + bubbleSide * (fighter.width * 0.3 * scale + bubbleHalf + 12), bubbleHalf + 4, W - bubbleHalf - 4),
      feetY - (fighter.height - headLocalY) * scale - fighter.zones.head.r * scale * 0.6,
    );

    // Floating numbers, words and sparks.
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      const p = ((f.real ? realT : world) - f.born) / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      const fdt = f.real ? realDt : dt;
      f.view.x += f.vx * fdt;
      f.view.y += f.vy * fdt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const d = puffs[i]!;
      const p = (world - d.born) / d.life;
      if (p >= 1) {
        d.g.destroy();
        puffs.splice(i, 1);
        continue;
      }
      d.g.x += d.vx * dt;
      d.g.y += d.vy * dt;
      d.g.scale.set(1 + 1.6 * easeOut(p));
      d.g.alpha = 1 - p;
    }

    for (let i = cracks.length - 1; i >= 0; i--) {
      const c = cracks[i]!;
      // Floor cracks stay a while, then fade; the K.O.'s stay to the end.
      const age = world - c.born;
      c.g.alpha = c.keep ? 1 : 1 - clamp((age - 3) / 1.5);
      if (c.g.alpha <= 0) {
        c.g.destroy();
        cracks.splice(i, 1);
      }
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i]!;
      const secs = world - s.start;
      const p = secs / s.ms;
      if (p >= 1) {
        s.ring.destroy();
        shockwaves.splice(i, 1);
        continue;
      }
      s.f.time = secs;
      filters.push(s.f);
      const r = s.f.speed * secs;
      s.ring.clear().circle(s.x, s.y, r).stroke({ width: lerp(s.big ? 28 : 18, 2, p), color: 0xffffff, alpha: 1 - p }).circle(s.x, s.y, r * 0.82).stroke({ width: lerp(10, 1, p), color: colour, alpha: 1 - p });
      // A flat ring along the ground under his feet as well, gone before it grows into bands across the screen.
      if (!s.big || s.y > H * 0.45) {
        const gp = clamp(p / 0.5);
        if (gp < 1) s.ring.ellipse(thugX, feetY + 6, r * 0.9, r * 0.14).stroke({ width: lerp(8, 1, gp), color: 0xffffff, alpha: 0.55 * (1 - gp) });
      }
    }

    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i]!;
      // Speed lines hold still through the freeze, then flicker as world time moves.
      const p = (world - l.start) / l.ms;
      if (p >= 1) {
        l.g.destroy();
        lines.splice(i, 1);
        continue;
      }
      const slot = Math.floor((world - l.start) / 0.05);
      if (slot !== l.slot) {
        l.slot = slot;
        l.g.clear();
        for (let j = 0; j < 44; j++) {
          const a = Math.random() * Math.PI * 2;
          const r0 = minSide * (0.2 + Math.random() * 0.12);
          const w = 0.005 + Math.random() * 0.012;
          l.g.poly([l.x + Math.cos(a) * r0, l.y + Math.sin(a) * r0, l.x + Math.cos(a - w) * diag, l.y + Math.sin(a - w) * diag, l.x + Math.cos(a + w) * diag, l.y + Math.sin(a + w) * diag]).fill(0xffffff);
        }
      }
      l.g.alpha = 0.85 * (1 - easeIn(p));
    }

    // Impact frames: the kit draws the sheet; the thug and fist go over it as one-colour silhouettes.
    const cur = impact.clock.current;
    const fi = impact.clock.frame(now);
    const look: ImpactLook | null = cur && fi >= 0 ? cur.looks[fi]! : null;
    if (look && look !== 'ink') {
      const ink = look === 'white' ? 0x000000 : look === 'tint' ? colour : 0xffffff;
      silhouettes.visible = true;
      silMesh.texture = body.texture;
      silInk.matrix = solidMatrix(ink);
      silThug.position.copyFrom(body.view.position);
      silThug.rotation = body.view.rotation;
      silThug.scale.copyFrom(body.view.scale);
      silThug.visible = body.view.visible;
      paintFist(silArm, silFist, fx0, fy0, fs, flight ? tilt : fist.rotation, ink);
      silArm.visible = silFist.visible = fistLayer.alpha > 0.05;
    } else {
      silhouettes.visible = false;
    }
    if (step.ink) filters.push(step.ink);

    // Health bar: the red drops at once, the white lag drains after a beat.
    const hpP = Math.max(0, hp) / THUG_HP;
    if (now >= lagHoldUntil) lagHp = Math.max(hp, lagHp - THUG_HP * realDt * 0.9);
    const lagP = Math.max(0, lagHp) / THUG_HP;
    hpLag.clear().rect(barX, barY, barW * lagP, barH).fill(0xffffff);
    hpFront.clear().rect(barX, barY, barW * hpP, barH).fill(hpP < 0.25 ? 0xff2e4d : 0xffc21a).rect(barX, barY, barW * hpP, barH * 0.35).fill({ color: 0xffffff, alpha: 0.35 });
    if (combo.visible) combo.scale.set(Math.max(1, combo.scale.x - realDt * 5));
    if (combo.visible && now - lastHitAt > COMBO_WINDOW_MS && phase === 'fighting') {
      combo.visible = false;
      comboCount = 0;
    }

    // KO finisher banner.
    if (phase === 'ko') {
      const k = now - koAt;
      if (k >= KO_BANNER_AT) {
        if (!koBanner.visible) {
          koBanner.visible = true;
          combo.visible = false;
          for (const f of floaters.splice(0)) f.view.destroy({ children: true });
          impact.shake(40);
          shockwave(W / 2, H * 0.4, true);
          sound.layer([{ cue: 'don', at: 0 }]);
        }
        const p = clamp((k - KO_BANNER_AT) / 400);
        koBanner.scale.set(lerp(3.2, 1, easeOutBack(p)));
        koFlash.alpha = 0.9 * (1 - clamp((k - KO_BANNER_AT) / 250));
      }
      if (k >= KO_END_MS) end({ outcome: 'ko', ms: koMs, hits, maxCombo });
    }
    if (phase === 'time') {
      const p = clamp((now - timeUpAt) / 400);
      timeBanner.scale.set(lerp(2.6, 1, easeOutBack(p)));
      if (now - timeUpAt >= TIME_END_MS) end({ outcome: 'time', ms: ROUND_MS, hits, maxCombo });
    }

    // Ripples, blur and the impact frame's ink bend the street and the thug; the health bar and banners stay readable.
    scene.filters = filters;
    app.render();
    report(now);
    if (!ended) raf = requestAnimationFrame(frame);
  };
  let readyFlashAt = -Infinity;

  // Words that sit over everything.
  const intro = {
    started: false,
    fightShown: false,
    round: bigText('ROUND 1', Math.min(W * 0.14, 64), 0xffffff, 0x000000, 8),
    fight: bigText('FIGHT!', Math.min(W * 0.22, 100), 0xff2b2b, 0xffffff, 8),
  };
  for (const t of [intro.round, intro.fight]) {
    t.position.set(W / 2, H * 0.42);
    t.visible = false;
    hud.addChild(t);
  }
  const twinkle = new Graphics();
  for (const [len, w, a] of [
    [minSide * 0.09, minSide * 0.016, 0],
    [minSide * 0.05, minSide * 0.012, Math.PI / 4],
  ] as const) {
    for (let i = 0; i < 4; i++) {
      const b = a + (i * Math.PI) / 2;
      twinkle.poly([Math.cos(b - Math.PI / 2) * w, Math.sin(b - Math.PI / 2) * w, Math.cos(b) * len, Math.sin(b) * len, Math.cos(b + Math.PI / 2) * w, Math.sin(b + Math.PI / 2) * w]).fill(0xffffff);
    }
  }
  twinkle.circle(0, 0, minSide * 0.018).fill(0xfff6c2);
  twinkle.visible = false;
  fx.addChild(twinkle);
  const koFlash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
  koFlash.alpha = 0;
  const koBanner = new Container();
  const koText = bigText('K.O.', Math.min(W * 0.36, 170), 0xff2b2b, 0xffffff, 10);
  const koSub = bigText('ノックアウト', Math.min(W * 0.07, 30), 0xffffff, 0x000000, 5, JAPANESE);
  koSub.position.set(0, Math.min(W * 0.36, 170) * 0.62);
  koBanner.addChild(koText, koSub);
  koBanner.position.set(W / 2, H * 0.4);
  koBanner.rotation = -0.1;
  koBanner.visible = false;
  const timeBanner = bigText('TIME!', Math.min(W * 0.26, 120), 0xffffff, 0x000000, 10);
  timeBanner.position.set(W / 2, H * 0.4);
  timeBanner.visible = false;
  hud.addChild(koFlash, koBanner, timeBanner);

  const end = (r: FightResult) => {
    if (ended) return;
    ended = true;
    phase = r.outcome === 'ko' ? 'ko' : 'time';
    host.dataset.state = 'over';
    o.onEnd(r);
  };

  report(performance.now());
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      ended = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      endRumble();
      sound.stop();
      body.destroy();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      vignetteTex.destroy(true);
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
