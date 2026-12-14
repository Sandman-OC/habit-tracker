import { ColorMatrixFilter, Container, Graphics, Text, type Filter } from 'pixi.js';
import { ShockwaveFilter } from 'pixi-filters';
import { bigText, clamp, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Sound } from '../sound.ts';
import { drawHand, drawShade, FRIENDS, saturationMatrix } from './figures.ts';
import { GOOD_MS, gradeTap, HAND_EVERY_S, isFull, stepMeter, TRAVEL_S, type Grade } from './rules.ts';

/**
 * Tag Team: friends' hands slide in from the sides toward the centre ring;
 * tap as one reaches it to land a high-five. Clean timing charges the team
 * meter and brings colour back to the scene the Loner Shade drains; a full
 * meter fires a team blast that scatters the shade into confetti, and it
 * re-forms for another go. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the other activities,
 * so a test that controls the page clock can step it frame by frame and tap
 * on the frame a hand arrives.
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

type Phase = 'play' | 'blast' | 'gone' | 'reform';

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
  born: number;
  life: number;
  pop: number;
}

/** A tap further than this from every hand's arrival is a stray touch, not a try: it costs nothing. */
const STRAY_MS = 450;
/** The blast's beam climbs to the shade in this long, then the shade bursts. */
const BEAM_S = 0.3;
const BLAST_S = 1.3;
/** Seconds the shade is gone before it starts to gather again, and how long it takes. */
const GONE_S = 1.2;
const REFORM_S = 0.8;
const HIT_STOP_MS = 90;
/** The scene keeps this much colour with an empty meter: grey but still readable. */
const MIN_SAT = 0.12;
const PINK = 0xff5fa2;
const GOLD = 0xffcc33;
const CONFETTI = [0xff5fa2, 0x3fc6ff, 0xffc83d, 0x7ce06a, 0xb07cff, 0xffffff];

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
  const shadeAt = { x: W / 2, y: H * 0.27 };
  const shadeScale = Math.min((W * 0.5) / 220, (H * 0.3) / 290);
  const handScale = Math.min(1, W / 390);
  const meterBox = { x: W * 0.12, y: H * 0.76, w: W * 0.76, h: 14 };

  // ---- Layers: the scene is what the shade drains; the HUD keeps its colour. ----
  const scene = new Container();
  const back = new Graphics();
  const shadeG = new Graphics();
  const beam = new Graphics();
  const ringG = new Graphics();
  const handsG = new Container();
  const bitsG = new Graphics();
  const flash = new Graphics();
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, shadeG, beam, ringG, handsG, bitsG);
  stage.addChild(scene, flash, words, hud);
  const drain = new ColorMatrixFilter();

  // A park at dusk strung with lights: the colour the shade takes away.
  back.rect(0, 0, W, H).fill(0x2a1846);
  back.rect(0, H * 0.45, W, H * 0.55).fill(0x3b2160);
  back.circle(W * 0.82, H * 0.12, 26).fill(0xffd88a);
  for (let i = 0; i < 4; i++) back.ellipse(W * (0.12 + i * 0.26), H * 0.46, W * 0.2, H * 0.07).fill(0x1f5a46);
  back.rect(0, H * 0.82, W, H * 0.18).fill(0x22163a);
  // Two strings of party lights sagging across the sky.
  for (let row = 0; row < 2; row++) {
    const y = H * (0.07 + row * 0.08);
    const sag = 34;
    back.moveTo(0, y).quadraticCurveTo(W / 2, y + sag * 2, W, y).stroke({ width: 1.5, color: 0x5a4a6a });
    for (let i = 1; i < 10; i++) {
      const u = i / 10;
      back.circle(u * W, y + sag * 4 * u * (1 - u), 4).fill(CONFETTI[(i + row) % 5]!);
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
  const meterLabel = new Text({ text: 'TEAM', style: { fontFamily: HEAVY, fontSize: 12, fontStyle: 'italic', fill: 0xffffff, fontWeight: '900' } });
  meterLabel.anchor.set(0.5, 1);
  meterLabel.position.set(W / 2, meterBox.y - 4);
  const squad = new Graphics();
  for (let i = 0; i < friends; i++) {
    const f = FRIENDS[i]!;
    const x = W / 2 + (i - (friends - 1) / 2) * Math.min(56, W / (friends + 1));
    const y = H * 0.93;
    squad.roundRect(x - 18, y - 6, 36, 30, 12).fill(f.sleeve).stroke({ width: 3, color: 0x0b0710 });
    squad.circle(x, y - 16, 13).fill(f.skin).stroke({ width: 3, color: 0x0b0710 });
  }
  const prompt = bigText('TAP AS A HAND HITS THE RING', Math.min(W * 0.05, 19), 0xffffff, 0x000000, 4);
  prompt.position.set(W / 2, ring.y + ring.r + 34);
  hud.addChild(teamText, meterG, meterLabel, squad, prompt);

  // ---- State ----
  let phase: Phase = 'play';
  let phaseAt = 0;
  let world = 0;
  let meter = 0;
  let shownMeter = 0;
  let hits = 0;
  let perfects = 0;
  let misses = 0;
  let blasts = 0;
  let shattered = false;
  let lastGrade: Grade | '' = '';
  let hitStopUntil = 0;
  let shake = 0;
  let flashFor = 0;
  let nextArrive = TRAVEL_S + 0.4;
  let handCount = 0;
  let ringPulse = 0;
  const hands: { hand: Hand; view: Graphics }[] = [];
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const shockwaves: { f: ShockwaveFilter; start: number }[] = [];
  let stopped = false;

  const nearestComing = () => {
    let best: Hand | null = null;
    for (const { hand } of hands) if (hand.state === 'coming' && (!best || Math.abs(hand.arrive - world) < Math.abs(best.arrive - world))) best = hand;
    return best;
  };

  const report = () => {
    const coming = nearestComing();
    const next = coming ? coming.arrive : phase === 'play' ? nextArrive : null;
    host.dataset.state = phase;
    host.dataset.friends = String(friends);
    host.dataset.meter = meter.toFixed(3);
    host.dataset.hits = String(hits);
    host.dataset.perfects = String(perfects);
    host.dataset.misses = String(misses);
    host.dataset.blasts = String(blasts);
    host.dataset.grade = lastGrade;
    host.dataset.ringX = String(Math.round(ring.x));
    host.dataset.ringY = String(Math.round(ring.y));
    host.dataset.saturation = saturation().toFixed(2);
    // Milliseconds of world time until the nearest hand reaches the ring, set off or not; empty outside play.
    host.dataset.nextArriveMs = next === null ? '' : String(Math.round((next - world) * 1000));
  };

  const saturation = () => (phase === 'play' ? lerp(MIN_SAT, 1, shownMeter) : 1);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, life: number, family = HEAVY, popScale = 1.6) => {
    const t = bigText(text, size, fill, stroke, size * 0.14, family);
    const view = new Container();
    view.addChild(t);
    view.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    view.rotation = (Math.random() - 0.5) * 0.2;
    words.addChild(view);
    floaters.push({ view, born: world, life, pop: popScale });
  };

  const burst = (x: number, y: number, n: number, speed: number, sparksOnly: boolean) => {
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
        c: spark ? 0xffffff : CONFETTI[i % CONFETTI.length]!,
        t: 0,
        life: spark ? 0.45 : 1.6 + Math.random() * 0.8,
      });
    }
  };

  const setPhase = (p: Phase) => {
    phase = p;
    phaseAt = world;
  };

  const blast = () => {
    setPhase('blast');
    blasts++;
    shattered = false;
    prompt.visible = false;
    // Hands still on their way leave the ring clear for the blast.
    for (const { hand } of hands) if (hand.state === 'coming') hand.state = 'missed';
    sound.layer([
      { cue: 'swoosh', at: 0 },
      { cue: 'boom', at: BEAM_S * 1000 },
      { cue: 'shatter', at: BEAM_S * 1000 },
      { cue: 'cheer', at: BEAM_S * 1000 + 250 },
    ]);
    pop('TEAM BLAST', W / 2, ring.y - ring.r - 30, Math.min(W * 0.1, 38), GOLD, 0x000000, 1.3, HEAVY, 1.6);
  };

  const shatterShade = () => {
    shattered = true;
    hitStopUntil = performance.now() + HIT_STOP_MS;
    flashFor = 2;
    shake = 16;
    shockwaves.push({ f: new ShockwaveFilter({ center: { ...shadeAt }, amplitude: 30, wavelength: 160, speed: 1100, brightness: 1.2, radius: -1, time: 0 }), start: world });
    // The shade scatters as confetti and white sparks: no blood.
    for (let i = 0; i < 4; i++) burst(shadeAt.x + (Math.random() - 0.5) * 120 * shadeScale, shadeAt.y + (Math.random() - 0.3) * 160 * shadeScale, 36, 520, false);
    pop('ドンッ', W / 2, shadeAt.y - 40, Math.min(W * 0.17, 66), 0xffffff, PINK, 1.2, JAPANESE, 1.4);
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
    shake = Math.max(shake, grade === 'perfect' ? 7 : 4);
    burst(ring.x, ring.y, grade === 'perfect' ? 22 : 12, 320, grade !== 'perfect');
    pop(grade === 'perfect' ? 'PERFECT' : 'GOOD', ring.x, ring.y - ring.r - 26, Math.min(W * 0.07, 26), grade === 'perfect' ? GOLD : 0xffffff, 0x000000, 0.7);
    pop('パァン', ring.x + (hand.side < 0 ? 50 : -50), ring.y + ring.r + 4, Math.min(W * 0.08, 30), 0xffffff, PINK, 0.5, JAPANESE, 1.5);
    sound.layer([{ cue: 'clap', at: 0 }]);
    prompt.visible = false;
    if (isFull(meter)) blast();
  };

  // ---- Input: a tap anywhere answers the hand nearest the ring ----
  const onDown = () => {
    if (phase !== 'play') return;
    const hand = nearestComing();
    if (!hand) return;
    const offsetMs = (world - hand.arrive) * 1000;
    if (Math.abs(offsetMs) > STRAY_MS) return;
    land(hand, gradeTap(offsetMs));
  };
  host.addEventListener('pointerdown', onDown);

  // ---- Frame ----
  let last = performance.now();
  let raf = 0;

  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const dt = now < hitStopUntil ? 0 : realDt;
    world += dt;
    const filters: Filter[] = [];

    // Hands set off so that one reaches the ring every HAND_EVERY_S while in play.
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

    if (phase === 'blast') {
      const k = world - phaseAt;
      if (k >= BEAM_S && !shattered) shatterShade();
      meter = Math.max(0, 1 - k / BLAST_S);
      if (k >= BLAST_S) {
        meter = 0;
        setPhase('gone');
      }
    } else if (phase === 'gone') {
      if (world - phaseAt >= GONE_S) setPhase('reform');
    } else if (phase === 'reform') {
      if (world - phaseAt >= REFORM_S) {
        setPhase('play');
        nextArrive = world + TRAVEL_S + 0.3;
        pop('AGAIN', W / 2, shadeAt.y + 150 * shadeScale, Math.min(W * 0.07, 28), 0xffffff, 0x000000, 1, HEAVY, 1.4);
      }
    }

    // The shade: floating in play, burst during the blast, gathering again as it re-forms.
    shadeG.clear();
    const bob = Math.sin(world * 1.6) * 6;
    const shadeVisible = phase === 'play' || phase === 'reform' || (phase === 'blast' && world - phaseAt < BEAM_S);
    if (shadeVisible) {
      const formed = phase === 'reform' ? easeOut(clamp((world - phaseAt) / REFORM_S)) : 1;
      // It shrinks back from each clean high-five, and leans in when the meter is low.
      const cower = 1 - 0.12 * shownMeter;
      drawShade(shadeG, world, formed);
      shadeG.scale.set(shadeScale * cower * lerp(1.4, 1, formed));
      shadeG.position.set(shadeAt.x, shadeAt.y + bob);
    }

    // The beam: every friend's colour climbing from the ring to the shade.
    beam.clear();
    if (phase === 'blast') {
      const k = world - phaseAt;
      const reach = easeOut(clamp(k / BEAM_S));
      const fade = 1 - clamp((k - BEAM_S) / 0.6);
      if (fade > 0) {
        const top = lerp(ring.y, shadeAt.y, reach);
        for (let i = 0; i < friends; i++) {
          const off = (i - (friends - 1) / 2) * 12;
          beam.moveTo(ring.x + off * 2, ring.y).lineTo(shadeAt.x + off, top).stroke({ width: 10, color: FRIENDS[i]!.sleeve, alpha: fade });
        }
        beam.moveTo(ring.x, ring.y).lineTo(shadeAt.x, top).stroke({ width: 14 + 10 * reach, color: 0xffffff, alpha: fade });
      }
    }

    // The centre ring: it pulses on a hit and brightens as the next hand nears.
    ringPulse = Math.max(0, ringPulse - realDt * 4);
    const near = nearestComing();
    const closing = near ? clamp(1 - Math.abs(near.arrive - world) / 0.5) : 0;
    ringG.clear();
    if (phase === 'play') {
      ringG.circle(ring.x, ring.y, ring.r * (1 + 0.25 * ringPulse)).stroke({ width: 5 + 3 * closing, color: 0xffffff, alpha: 0.55 + 0.45 * closing });
      ringG.circle(ring.x, ring.y, ring.r * 0.35).fill({ color: 0xffffff, alpha: 0.15 + 0.3 * closing });
    }

    // Confetti flutters down, sparks streak out and fade.
    bitsG.clear();
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.t += dt;
      if (b.t >= b.life) {
        bits.splice(i, 1);
        continue;
      }
      const paper = b.w > 3;
      b.vy += (paper ? 420 : 900) * dt;
      if (paper) {
        b.vx *= 1 - Math.min(1, dt * 2.2);
        b.vy = Math.min(b.vy, 140);
      }
      b.x += b.vx * dt + (paper ? Math.sin(b.t * 6 + b.spin) * 0.6 : 0);
      b.y += b.vy * dt;
      const cw = paper ? Math.max(1, b.w * Math.abs(Math.cos(b.spin * b.t))) : b.w;
      bitsG.rect(b.x - cw / 2, b.y - b.h / 2, cw, b.h).fill({ color: b.c, alpha: Math.min(1, (1 - b.t / b.life) * 3) });
    }

    // Floating words.
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      const p = (world - f.born) / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y -= 30 * dt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i]!;
      const secs = world - s.start;
      if (secs >= 0.8) {
        shockwaves.splice(i, 1);
        continue;
      }
      s.f.time = secs;
      filters.push(s.f);
    }

    // Two white frames as the shade bursts.
    flash.clear();
    if (flashFor > 0) {
      flash.rect(-40, -40, W + 80, H + 80).fill({ color: 0xffffff, alpha: flashFor === 2 ? 1 : 0.6 });
      host.dataset.flash = '1';
      flashFor--;
    } else host.dataset.flash = '';

    // The meter eases toward its value; the scene's colour follows it.
    shownMeter += (meter - shownMeter) * Math.min(1, realDt * 10);
    drain.matrix = saturationMatrix(saturation()) as ColorMatrixFilter['matrix'];
    filters.unshift(drain);
    meterG.clear().roundRect(meterBox.x, meterBox.y, meterBox.w, meterBox.h, 7).fill({ color: 0x000000, alpha: 0.55 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
    if (shownMeter > 0.01) meterG.roundRect(meterBox.x, meterBox.y, Math.max(meterBox.h, meterBox.w * shownMeter), meterBox.h, 7).fill(isFull(meter) || phase === 'blast' ? GOLD : PINK);

    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 60);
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
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
