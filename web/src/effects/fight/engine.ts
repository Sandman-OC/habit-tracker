import { ColorMatrixFilter, Container, Graphics, Text, type Filter } from 'pixi.js';
import { ShockwaveFilter, ZoomBlurFilter } from 'pixi-filters';
import { tierColour } from '../../theme.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { DeformBody } from './body.ts';
import type { FighterDef } from './fighter.ts';
import {
  COMBO_WINDOW_MS,
  damageFor,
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
 * Two clocks run: real time, which the round timer and hit-stop use, and
 * fight time, which freezes during hit-stop and crawls in the KO slow motion.
 * Sway, springs and particles move on fight time.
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

/** "ROUND 1" then "FIGHT!"; punches count from the bell. */
const INTRO_MS = 1300;
const HIT_STOP_MS = 100;
const MAX_HIT_STOP_MS = 130;
const KO_HIT_STOP_MS = 300;
/** The KO finisher: slow motion, then the thug flies, then the banner. */
const KO_SLOW_MS = 1500;
const KO_SLOW_SCALE = 0.15;
const KO_FLY_MS = 350;
const KO_BANNER_AT = KO_HIT_STOP_MS + KO_SLOW_MS + 150;
const KO_END_MS = KO_BANNER_AT + 1700;
const TIME_END_MS = 2200;
const RECOIL_MS = 170;
const TAUNT_EVERY_MS = 4500;
const TAUNT_SHOW_MS = 2300;

/** Grey scale pushed to pure black and white; the impact frame's look. */
const INK_MATRIX = (invert: boolean): ColorMatrixFilter['matrix'] => {
  const k = invert ? -9 : 9;
  const o = invert ? 4.5 : -3.5;
  const row = [0.3 * k, 0.59 * k, 0.11 * k, 0, o];
  return [...row, ...row, ...row, 0, 0, 0, 1, 0] as unknown as ColorMatrixFilter["matrix"];
};

interface Floater {
  view: Container;
  born: number;
  life: number;
  vx: number;
  vy: number;
  pop: number;
}

export async function startFight(o: FightOptions): Promise<Fight> {
  const app = await getPixi();
  const { host, fighter, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const minSide = Math.min(W, H);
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
  /** How high on the thug a punch of this power lands: weak ones hit the legs, a full pull the head. */
  const reachY = (power: number) =>
    lerp(feetY - 40 * scale, feetY - (fighter.height - headLocalY) * scale, clamp((power - MIN_POWER) / (MAX_POWER - MIN_POWER)));

  // ---- Layers ----
  const scene = new Container();
  const back = new Graphics();
  const impact = new Graphics();
  const thugLayer = new Container();
  const fx = new Container();
  const fistLayer = new Container();
  // Hit words sit outside the scene so its shockwave and ink filters never warp them.
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, impact, thugLayer, fx, fistLayer);
  stage.addChild(scene, words, hud);

  // A night street: dark wall, a lamp's pool of light, the ground line.
  back.rect(0, 0, W, H).fill(0x0d0814);
  back.circle(W / 2, feetY - H * 0.18, H * 0.42).fill({ color: colour, alpha: 0.07 });
  back.circle(W / 2, feetY - H * 0.18, H * 0.26).fill({ color: 0xfff1c9, alpha: 0.05 });
  back.rect(0, feetY, W, H - feetY).fill(0x171022);
  back.moveTo(0, feetY).lineTo(W, feetY).stroke({ width: 3, color: 0x2f2640 });
  back.ellipse(W / 2, feetY + 4, W * 0.36, 10).fill({ color: 0x000000, alpha: 0.4 });

  const body = new DeformBody(app, fighter);
  body.view.scale.set(scale);
  body.view.position.set(W / 2, feetY);
  thugLayer.addChild(body.view);
  const shadow = new Graphics().ellipse(0, 0, fighter.width * 0.45 * scale, 9).fill({ color: 0x000000, alpha: 0.5 });
  shadow.position.set(W / 2, feetY + 2);
  scene.addChildAt(shadow, 1);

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

  // Arm and fist, drawn fresh every frame.
  const arm = new Graphics();
  const fist = new Graphics();
  const guide = new Graphics();
  fistLayer.addChild(guide, arm, fist);

  const drawFist = (x: number, y: number, s: number, tilt: number) => {
    const r = fistR * s;
    arm.clear();
    // The sleeve runs from the bottom of the screen to the wrist, thinning towards it.
    const bx = W / 2 + (x - W / 2) * 0.35;
    const ang = Math.atan2(y - (H + 40), x - bx);
    const nx = Math.cos(ang + Math.PI / 2);
    const ny = Math.sin(ang + Math.PI / 2);
    const w0 = fistR * 1.3;
    const w1 = r * 0.75;
    arm
      .poly([bx + nx * w0, H + 40 + ny * w0, x + nx * w1, y + ny * w1, x - nx * w1, y - ny * w1, bx - nx * w0, H + 40 - ny * w0])
      .fill(0x2a2236)
      .stroke({ width: 3, color: 0x000000 });
    fist.clear();
    fist.position.set(x, y);
    fist.rotation = tilt;
    fist.roundRect(-r, -r * 0.9, r * 2, r * 1.8, r * 0.55).fill(0xe7b088).stroke({ width: 4, color: 0x000000 });
    // Taped knuckles in the streak tier's colour.
    fist.roundRect(-r * 1.02, -r * 0.92, r * 2.04, r * 0.62, r * 0.3).fill(colour).stroke({ width: 3, color: 0x000000 });
    for (let i = 1; i < 4; i++) fist.moveTo(-r + (2 * r * i) / 4, -r * 0.3).lineTo(-r + (2 * r * i) / 4, r * 0.2).stroke({ width: 3, color: 0x000000 });
    fist.roundRect(-r * 0.7, r * 0.25, r * 1.2, r * 0.42, r * 0.2).fill(0xd99c76).stroke({ width: 3, color: 0x000000 });
  };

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
  const powerText = new Text({
    text: `${o.tierName.toUpperCase()} POWER ×${mult.toFixed(2)}`,
    style: { fontFamily: HEAVY, fontSize: 12, fontStyle: 'italic', fill: colour, fontWeight: '900', stroke: { color: 0x000000, width: 3 } },
  });
  powerText.anchor.set(1, 0);
  powerText.position.set(W - barX, barY + barH + 6);
  const comboNum = bigText('', Math.min(W * 0.12, 48), 0xffe14d, 0x000000, 7);
  const comboLabel = bigText('COMBO', Math.min(W * 0.05, 20), 0xffffff, 0x000000, 4);
  const combo = new Container();
  combo.addChild(comboNum, comboLabel);
  comboLabel.position.set(0, Math.min(W * 0.09, 36));
  // Anchored at its right edge so a long count and its pop grow into the screen, never off it;
  // at body height, below where damage numbers rise from his head.
  comboNum.anchor.set(1, 0.5);
  comboLabel.anchor.set(1, 0.5);
  combo.position.set(W - 16, H * 0.47);
  combo.rotation = 0.12;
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
  let hitStopUntil = 0;
  let impactFrames = 0;
  let impactInvertFirst = false;
  let world = 0;
  let swayPhase = 0;
  let shake = 0;
  let nextTauntAt = INTRO_MS + 2500;
  let tauntUntil = 0;
  let tauntIndex = 0;
  let thugX = W / 2;
  let thugY = feetY;
  let thugRot = 0;
  let thugScale = 1;
  let koDir = { x: 0, y: -1 };
  let ended = false;
  const floaters: Floater[] = [];

  // Fist: resting, pulled back by a finger, flying, or recoiling.
  let drag: { id: number; x0: number; y0: number; dx: number; dy: number } | null = null;
  let flight: { punch: Punch; from: { x: number; y: number }; to: { x: number; y: number }; start: number; ms: number } | null = null;
  let recoil: { from: { x: number; y: number }; start: number } | null = null;

  // Per-frame screen effects.
  const shockwaves: { f: ShockwaveFilter; start: number; ms: number; ring: Graphics; x: number; y: number; big: boolean }[] = [];
  const lines: { g: Graphics; start: number; ms: number; x: number; y: number; slot: number }[] = [];
  const ink = new ColorMatrixFilter();
  const koZoom = new ZoomBlurFilter({ strength: 0, center: { x: W / 2, y: feetY - 150 * scale }, innerRadius: 40 });

  const report = () => {
    host.dataset.state = ended ? 'over' : phase;
    host.dataset.hp = String(Math.max(0, hp));
    host.dataset.combo = String(comboCount);
    host.dataset.hits = String(hits);
    host.dataset.punches = String(punches);
    host.dataset.hitstop = performance.now() < hitStopUntil ? '1' : '0';
    host.dataset.distortion = body.distortion.toFixed(2);
    host.dataset.fistX = String(Math.round(fistRest.x));
    host.dataset.fistY = String(Math.round(fistRest.y));
    host.dataset.maxPull = String(Math.round(maxPull));
    host.dataset.headX = String(Math.round(thugX));
    host.dataset.headY = String(Math.round(feetY - (fighter.height - headLocalY) * scale));
    host.dataset.feetY = String(Math.round(feetY));
    host.dataset.ready = String(phase === 'fighting' && !flight && !recoil && !drag);
  };

  // ---- Effects spawned by a hit ----
  const floatText = (text: string, size: number, fill: number, x: number, y: number, life: number, vy = -90, family = HEAVY, pop = 1.8) => {
    const t = bigText(text, size, fill, 0x000000, size * 0.14, family);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    floaters.push({ view, born: world, life, vx: (Math.random() - 0.5) * 40, vy, pop });
    return t.width;
  };

  const sparks = (x: number, y: number, n: number, big: boolean) => {
    const g = new Graphics();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const r1 = minSide * (big ? 0.22 : 0.14) * (0.6 + Math.random() * 0.6);
      // Thin wedges: wide ones at the KO's count merge into a white disc that hides his face.
      const w = 0.06;
      g.poly([Math.cos(a - w) * 8, Math.sin(a - w) * 8, Math.cos(a) * r1, Math.sin(a) * r1, Math.cos(a + w) * 8, Math.sin(a + w) * 8]).fill(i % 3 ? 0xffffff : 0xffe14d);
    }
    g.circle(0, 0, minSide * (big ? 0.05 : 0.035)).fill(0xffffff);
    const view = new Container();
    view.addChild(g);
    view.position.set(x, y);
    fx.addChild(view);
    floaters.push({ view, born: world, life: 0.22, vx: 0, vy: 0, pop: 0.6 });
  };

  const shockwave = (x: number, y: number, big: boolean) => {
    const f = new ShockwaveFilter({ center: { x, y }, amplitude: big ? 40 : 24, wavelength: big ? 180 : 120, speed: big ? 1300 : 900, brightness: 1.2, radius: -1, time: 0 });
    const ring = new Graphics();
    fx.addChild(ring);
    shockwaves.push({ f, start: world, ms: big ? 0.8 : 0.5, ring, x, y, big });
  };

  const speedLines = (x: number, y: number, ms: number) => {
    const g = new Graphics();
    fx.addChildAt(g, 0);
    lines.push({ g, start: world, ms, x, y, slot: -1 });
  };

  const land = (p: Punch, at: { x: number; y: number }, now: number) => {
    punches++;
    // Hit test against the thug where he stands now, in his drawing's units.
    const lx = (at.x - thugX) / scale + fighter.width / 2;
    const ly = fighter.height - (feetY - at.y) / scale;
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
    lagHoldUntil = now + 420;
    const max = p.power >= MAX_POWER;
    const ko = hp <= 0;
    const force = ko ? 1.6 : (0.35 + 0.65 * p.power) * (max ? 1.35 : 1) * (zone === 'head' ? 1.1 : 1);

    body.punch({ x: lx, y: ly, dir: p.dir, force }, now);
    hitStopUntil = now + (ko ? KO_HIT_STOP_MS : max ? MAX_HIT_STOP_MS : HIT_STOP_MS);
    impactFrames = ko || max ? 3 : 2;
    impactInvertFirst = !impactInvertFirst;
    shake = Math.max(shake, (ko ? 34 : 8 + 16 * p.power) * (max ? 1.4 : 1));
    sparks(at.x, at.y, ko ? 22 : 14, max || ko);
    shockwave(at.x, at.y, max || ko);
    speedLines(at.x, at.y, ko ? 0.25 : 0.26);

    if (ko) {
      // The finishing blow's number plays alone in the slow motion, not under a pile of earlier ones.
      for (let i = floaters.length - 1; i >= 0; i--) {
        if (floaters[i]!.view.parent !== words) continue;
        floaters[i]!.view.destroy({ children: true });
        floaters.splice(i, 1);
      }
      combo.visible = false;
    }
    const size = minSide * (0.09 + Math.min(0.09, dmg / 900));
    const fill = dmg >= 80 ? 0xff2b2b : dmg >= 40 ? 0xffe14d : 0xffffff;
    const numW = floatText(String(dmg), size, fill, at.x, at.y - 20, 0.9);
    // HEAD! and MAX! stack in a column on the roomier side of the number, below the timer,
    // spaced for the number's pop so the three never cover one another.
    const side = at.x < W / 2 ? 1 : -1;
    const colX = (wordW: number) => at.x + side * (numW * 0.85 + wordW / 2);
    const headSize = minSide * 0.055;
    const maxSize = minSide * 0.075;
    if (zone === 'head') floatText('HEAD!', headSize, 0xffffff, colX(headSize * 3.4), at.y - 20 - size * 0.35, 0.7, -60, HEAVY, 1.2);
    if (max) floatText('MAX!', maxSize, colour, colX(maxSize * 2.8), at.y - 20 + size * 0.45, 0.8, -40, HEAVY, 1.2);
    if (comboCount >= 2 && !ko) {
      combo.visible = true;
      comboNum.text = `${comboCount} HITS`;
      comboNum.style.fill = comboCount >= 8 ? 0xff2b2b : comboCount >= 4 ? 0xff8a1f : 0xffe14d;
      combo.scale.set(1.6);
    }
    if (!ko && (comboCount === 5 || comboCount === 10)) floatText('ドドド', minSide * 0.14, 0xffe14d, W * 0.2, H * 0.3, 1, -30, JAPANESE);
    host.dataset.last = `${zone}:${dmg}`;

    const cues: { cue: Cue; at: number }[] = [{ cue: max || ko ? 'smash' : 'punch', at: 0 }];
    if (zone === 'head') cues.push({ cue: 'crack', at: 0 });
    if (comboCount >= 4) cues.push({ cue: 'don', at: 40 });
    if (ko) {
      phase = 'ko';
      koAt = now;
      koMs = now - fightStart;
      koDir = { x: p.dir.x, y: p.dir.y };
      body.limp = true;
      body.setMood('ko');
      drag = null;
      bubble.visible = false;
      cues.push({ cue: 'ko', at: KO_HIT_STOP_MS });
      sound.play(cues);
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
  const onDown = (e: PointerEvent) => {
    if (phase !== 'fighting' || flight || recoil || drag) return;
    const p = toLocal(e);
    // Anywhere below the thug's feet grabs the fist, so a thumb need not find it exactly.
    if (p.y < feetY) return;
    drag = { id: e.pointerId, x0: p.x, y0: p.y, dx: 0, dy: 0 };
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
    const punch = punchFromDrag(dx, dy, maxPull);
    const from = { x: fistRest.x + dx, y: fistRest.y + dy };
    if (!punch || phase !== 'fighting') {
      recoil = { from, start: performance.now() };
      return;
    }
    const ty = reachY(punch.power);
    const t = (from.y - ty) / -punch.dir.y;
    const to = { x: from.x + punch.dir.x * t, y: ty };
    flight = { punch, from, to, start: performance.now(), ms: 150 - 60 * punch.power };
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
    const stopped = now < hitStopUntil;
    const slow = phase === 'ko' && now - koAt < KO_HIT_STOP_MS + KO_SLOW_MS;
    const dt = stopped ? 0 : realDt * (slow ? KO_SLOW_SCALE : 1);
    world += dt;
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
        timeBanner.visible = true;
        say(fighter.winLine);
        tauntUntil = Infinity;
        sound.play([{ cue: 'bell', at: 0 }]);
      }
    }

    // Fist: flying, recoiling, pulled or resting.
    let fx0 = fistRest.x;
    let fy0 = fistRest.y;
    let fs = 1;
    let tilt = 0;
    if (flight) {
      const p = clamp((now - flight.start) / flight.ms);
      const e = easeIn(p);
      fx0 = lerp(flight.from.x, flight.to.x, e);
      fy0 = lerp(flight.from.y, flight.to.y, e);
      fs = lerp(1, 0.62, e);
      tilt = Math.atan2(flight.punch.dir.y, flight.punch.dir.x) + Math.PI / 2;
      if (p >= 1) {
        const f = flight;
        flight = null;
        land(f.punch, f.to, now);
        recoil = { from: f.to, start: now };
      }
    } else if (recoil) {
      const p = clamp((now - recoil.start) / RECOIL_MS);
      // The fist holds on the thug through the hit-stop, then snaps back.
      const q = now < hitStopUntil ? 0 : easeOut(p);
      fx0 = lerp(recoil.from.x, fistRest.x, q);
      fy0 = lerp(recoil.from.y, fistRest.y, q);
      fs = lerp(0.62, 1, q);
      if (p >= 1 && now >= hitStopUntil) recoil = null;
    } else if (drag) {
      fx0 = fistRest.x + drag.dx;
      fy0 = fistRest.y + drag.dy;
      tilt = Math.atan2(-drag.dy, -drag.dx) + Math.PI / 2;
    }
    if (phase === 'ko' || phase === 'time') fistLayer.alpha = Math.max(0, fistLayer.alpha - realDt * 3);
    drawFist(fx0, fy0, fs, Math.hypot(drag?.dx ?? 0, drag?.dy ?? 0) > 4 || flight ? tilt : 0);

    // Aim guide while pulling: where the punch will land and how hard.
    guide.clear();
    if (drag) {
      const punch = punchFromDrag(drag.dx, drag.dy, maxPull);
      const from = { x: fistRest.x + drag.dx, y: fistRest.y + drag.dy };
      if (punch) {
        const ty = reachY(punch.power);
        const tt = (from.y - ty) / -punch.dir.y;
        const tx = from.x + punch.dir.x * tt;
        const hot = punch.power >= MAX_POWER ? 0xff2b2b : punch.power > 0.6 ? 0xffb020 : 0xffffff;
        for (let i = 1; i <= 9; i++) {
          const q = i / 10;
          guide.circle(lerp(from.x, tx, q), lerp(from.y, ty, q), 3 + q * 2).fill({ color: hot, alpha: 0.85 });
        }
        guide.circle(tx, ty, 16).stroke({ width: 4, color: hot }).moveTo(tx - 24, ty).lineTo(tx + 24, ty).moveTo(tx, ty - 24).lineTo(tx, ty + 24).stroke({ width: 3, color: hot });
        guide
          .arc(from.x, from.y, fistR * 1.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * punch.power)
          .stroke({ width: 7, color: hot, cap: 'round' });
      }
      host.dataset.power = punch ? punch.power.toFixed(2) : '0';
    }

    // The thug: sway, breathe, react; or fly away after the KO.
    const hurtSpeed = 0.9 + 1.4 * (1 - Math.max(0, hp) / THUG_HP);
    if (phase !== 'ko') {
      swayPhase += dt * hurtSpeed;
      thugX = W / 2 + W * 0.17 * Math.sin(swayPhase) + W * 0.04 * Math.sin(swayPhase * 2.7);
      thugY = feetY;
    } else {
      const k = now - koAt;
      const slowP = clamp((k - KO_HIT_STOP_MS) / KO_SLOW_MS);
      const flyP = clamp((k - KO_HIT_STOP_MS - KO_SLOW_MS) / KO_FLY_MS);
      const drift = easeOut(slowP) * H * 0.05;
      const away = easeIn(flyP) * H * 1.3;
      thugY = feetY + koDir.y * (drift + away) * 0.6 - flyP * H * 0.1;
      thugX = thugX + koDir.x * realDt * (slow ? 30 : 0) + koDir.x * (flyP > 0 ? realDt * W * 3 : 0);
      thugRot = (koDir.x >= 0 ? 1 : -1) * (0.25 * easeOut(slowP) + 4 * easeIn(flyP));
      thugScale = 1 - 0.55 * flyP;
      if (slow) {
        koZoom.strength = 0.25 * Math.sin(slowP * Math.PI);
        koZoom.center = { x: thugX, y: thugY - 150 * scale };
        filters.push(koZoom);
      }
    }
    const breathe = phase === 'ko' ? 0 : 0.015 * Math.sin(world * 2.4);
    body.update(dt, now, breathe);
    body.view.position.set(thugX, thugY);
    body.view.rotation = thugRot;
    body.view.scale.set(scale * thugScale);
    shadow.x = thugX;
    shadow.alpha = phase === 'ko' ? 1 - clamp((now - koAt - KO_HIT_STOP_MS - KO_SLOW_MS) / 200) : 1;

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
      const p = (world - f.born) / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.x += f.vx * dt;
      f.view.y += f.vy * dt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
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
      s.ring.clear().circle(s.x, s.y, r).stroke({ width: lerp(s.big ? 24 : 14, 2, p), color: 0xffffff, alpha: 1 - p }).circle(s.x, s.y, r * 0.82).stroke({ width: lerp(8, 1, p), color: colour, alpha: 1 - p });
    }

    const diag = Math.hypot(W, H);
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i]!;
      // Speed lines hold still through the hit-stop, then flicker as fight time moves.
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
        for (let j = 0; j < 40; j++) {
          const a = Math.random() * Math.PI * 2;
          const r0 = minSide * (0.2 + Math.random() * 0.12);
          const w = 0.005 + Math.random() * 0.012;
          l.g
            .poly([l.x + Math.cos(a) * r0, l.y + Math.sin(a) * r0, l.x + Math.cos(a - w) * diag, l.y + Math.sin(a - w) * diag, l.x + Math.cos(a + w) * diag, l.y + Math.sin(a + w) * diag])
            .fill(0xffffff);
        }
      }
      l.g.alpha = 0.85 * (1 - easeIn(p));
    }

    // Impact frame: two or three rendered frames of pure black and white.
    impact.clear();
    if (impactFrames > 0) {
      const k = 3 - impactFrames;
      const invert = (k % 2 === 0) === impactInvertFirst;
      ink.matrix = INK_MATRIX(invert);
      filters.push(ink);
      const cx = shockwaves.at(-1)?.x ?? W / 2;
      const cy = shockwaves.at(-1)?.y ?? H / 2;
      for (let j = 0; j < 22; j++) {
        const a = (j / 22) * Math.PI * 2 + k * 0.4;
        impact.poly([cx, cy, cx + Math.cos(a - 0.05) * diag, cy + Math.sin(a - 0.05) * diag, cx + Math.cos(a + 0.05) * diag, cy + Math.sin(a + 0.05) * diag]).fill(0xffffff);
      }
      host.dataset.impact = invert ? 'white' : 'black';
      host.dataset.impactFrames = String(Number(host.dataset.impactFrames ?? 0) + 1);
      impactFrames--;
    } else {
      host.dataset.impact = '';
    }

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
          shake = Math.max(shake, 40);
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

    // Screen shake decays on real time, so it rattles through the hit-stop.
    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 120);
    stage.position.set(sx, sy);
    // Ripples, blur and the impact frame bend the street and the thug; the health bar and banners stay readable.
    scene.filters = filters;
    app.render();
    report();
    if (!ended) raf = requestAnimationFrame(frame);
  };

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

  report();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      ended = true;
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
