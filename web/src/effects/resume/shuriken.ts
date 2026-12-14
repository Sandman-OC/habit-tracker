import { ColorMatrixFilter, Container, Graphics, type Text } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeOutBack, getPixi, inkMatrix, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { drawStar, GOLD, JOBS_GREEN } from './paper.ts';
import { damageOf, GHOSTER_HP, goldFor, nextThrow, RESPAWN_S, throwFromFlick } from './rules.ts';

/**
 * Résumé Shuriken: the Ghoster, a faceless suit who never writes back,
 * drifts over a night office block. Flick up to throw paper shuriken at it.
 * Gold ones, one per application this week, hit three times as hard. Ten
 * hits shred it into paper and it rises again. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the fight, so a test
 * that controls the page clock can step it frame by frame. World time stops
 * during hit-stop; shake and the impact frame run on real time.
 * Positions follow the screen; sizes are the plan's 360 x 700 phone units
 * times u.
 */

export interface ShurikenOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** Job applications logged this week: the gold shuriken each Ghoster gets. */
  applications: number;
  /** The screen's title and close button end here, in pixels; the health bar goes below them. */
  hudTop: number;
  sound: Sound;
}

export interface ShurikenGame {
  stop(): void;
}

const GRAVITY = 260;
const SPIN = 26;
/** Where the Ghoster hovers, as shares of the screen. */
const HOVER_Y = 0.34;
const SWAY_X = 0.26;
/** How long the Ghoster stays see-through (and throws pass through it), and how often. */
const PHASE_S = 0.9;
const PHASE_EVERY = [2.8, 4.2] as const;
const FIRST_PHASE_S = 3.4;
const PLAIN_STOP_S = 0.04;
const GOLD_STOP_S = 0.07;
const GOLD_IMPACT_S = 0.08;
const SHRED_STOP_S = 0.13;
const SHRED_IMPACT_S = 0.15;
const MAX_DT = 0.05;

interface Star {
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gold: boolean;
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

interface Pop {
  view: Text;
  t: number;
  life: number;
}

/** The Ghoster in phone units, feet hanging below the origin: a suit, tie and gloves under a blank head, fading out below the waist. */
function drawGhoster(g: Graphics) {
  const SUIT = 0x1d2340;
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

export async function startShuriken(o: ShurikenOptions): Promise<ShurikenGame> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const u = Math.min(W / 360, H / 700);
  const gold = goldFor(o.applications);

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.filterArea = app.screen;
  stage.alpha = 1;
  stage.position.set(0, 0);

  // The impact frame inks the scene; the HUD and hit words stay readable on top.
  const scene = new Container();
  const words = new Container();
  const hud = new Container();
  stage.addChild(scene, words, hud);

  // ---- A night office block: lit and dark windows, a dark street, low roofs. ----
  const back = new Graphics();
  const bands = 24;
  // The sky runs past every edge so a screen shake never shows the page behind it.
  const edge = 24;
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
  const impact = new Graphics();
  scene.addChild(back, impact);

  const ghost = new Container();
  const ghostBody = new Graphics();
  drawGhoster(ghostBody);
  const stuckLayer = new Container();
  ghost.addChild(ghostBody, stuckLayer);
  ghost.scale.set(u);
  const flying = new Container();
  const bitsLayer = new Container();
  scene.addChild(ghost, bitsLayer, flying);

  // ---- HUD ----
  const bar = new Graphics();
  const barW = 160 * u;
  const barX = W / 2 - barW / 2;
  const barY = o.hudTop + 10;
  const goldText = bigText('', 13 * u, GOLD, 0x000000, 13 * u * 0.18);
  goldText.anchor.set(0, 0.5);
  goldText.position.set(16, H - 40 * u);
  const weekText = bigText(`${o.applications} APPLIED THIS WEEK = ${gold} GOLD`, 10 * u, 0xccffee, 0x000000, 2);
  weekText.anchor.set(1, 0.5);
  weekText.position.set(W - 16, H - 40 * u);
  const hint = bigText('FLICK UP TO THROW', 18 * u, 0xffffff, 0x000000, 18 * u * 0.18);
  hint.position.set(W / 2, H * (600 / 700));
  hud.addChild(bar, goldText, weekText, hint);

  // ---- State ----
  const gh = { x: W / 2, y: H * HOVER_Y, t: 0, hp: GHOSTER_HP, phaseIn: FIRST_PHASE_S, phasing: 0, recoil: 0, alive: true, respawn: 0, rise: 1 };
  let goldLeft = gold;
  let stars: Star[] = [];
  let bits: Bit[] = [];
  let pops: Pop[] = [];
  let shake = 0;
  let stopUntil = 0;
  let impactUntil = 0;
  let impactLen = 1;
  let impactAt = { x: 0, y: 0 };
  let hits = 0;
  let throws = 0;
  let shreds = 0;
  let impactFrames = 0;
  let last = performance.now();
  let raf = 0;
  let stopped = false;
  const ink = new ColorMatrixFilter();
  const downs = new Map<number, { x: number; y: number; t: number }>();

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, jp: boolean, life: number, rot = 0) => {
    const t = bigText(text, size * u, fill, stroke, size * u * 0.18, jp ? JAPANESE : undefined);
    t.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    t.rotation = rot;
    words.addChild(t);
    pops.push({ view: t, t: 0, life });
  };

  /** Paper strips and white sparks: the clean choice, no blood. */
  const burst = (x: number, y: number, n: number, o2: { a?: number; spread?: number; v0: number; v1: number; colours: number[]; r0: number; r1: number; g: number; l0: number; l1: number }) => {
    for (let i = 0; i < n; i++) {
      const a = o2.a === undefined ? Math.random() * Math.PI * 2 : o2.a + (Math.random() * 2 - 1) * (o2.spread ?? 0);
      const v = lerp(o2.v0, o2.v1, Math.random()) * u;
      const r = lerp(o2.r0, o2.r1, Math.random()) * u;
      const c = o2.colours[i % o2.colours.length]!;
      const view = new Graphics().rect(-r * 0.5, -r * 2.2, r, r * 4.4).fill(c);
      // White strips are paper: two ruled lines on each.
      if (c === 0xffffff || c === 0xe8ecf2) view.rect(-r * 0.3, -r * 1.4, r * 0.6, 1).fill(0x99aaaa).rect(-r * 0.3, -r * 0.4, r * 0.6, 1).fill(0x99aaaa);
      view.rotation = Math.random() * Math.PI * 2;
      bitsLayer.addChild(view);
      bits.push({ view, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: Math.random() * 24 - 12, g: o2.g * u, t: 0, life: lerp(o2.l0, o2.l1, Math.random()) });
    }
  };

  const sparkle = (x: number, y: number, big: boolean) => {
    const view = new Graphics();
    rays(view, 0, 0, 0xffffff, big ? 16 : 10, 4 * u, (big ? 46 : 30) * u);
    view.circle(0, 0, (big ? 9 : 6) * u).fill(0xffffff);
    view.position.set(x, y);
    bitsLayer.addChild(view);
    bits.push({ view, x, y, vx: 0, vy: 0, vr: 0, g: 0, t: 0, life: 0.14 });
  };

  const startImpact = (x: number, y: number, len: number, stop: number, now: number) => {
    impactUntil = now + len * 1000;
    impactLen = len * 1000;
    impactAt = { x, y };
    stopUntil = Math.max(stopUntil, now + stop * 1000);
  };

  const hit = (s: Star, now: number) => {
    gh.hp -= damageOf(s.gold);
    hits++;
    const stuck = drawStar(new Graphics(), { gold: s.gold });
    stuck.position.set((s.x - gh.x) / u, (s.y - gh.y) / u);
    stuck.rotation = s.view.rotation;
    stuck.scale.set(0.55);
    stuckLayer.addChild(stuck);
    gh.recoil = 1;
    play('thunk');
    shake = Math.max(shake, s.gold ? 8 : 4);
    if (s.gold) startImpact(s.x, s.y, GOLD_IMPACT_S, GOLD_STOP_S, now);
    else stopUntil = Math.max(stopUntil, now + PLAIN_STOP_S * 1000);
    pop(s.gold ? 'ズドンッ' : 'ズドッ', s.x + (Math.random() * 40 - 20) * u, s.y - 34 * u, s.gold ? 34 : 24, 0xffffff, s.gold ? 0xa87b00 : 0x000000, true, 0.6, Math.random() * 0.5 - 0.25);
    sparkle(s.x, s.y, s.gold);
    burst(s.x, s.y, s.gold ? 14 : 6, { a: Math.atan2(s.vy, s.vx), spread: 1.2, v0: 80, v1: 300, colours: [0xffffff], r0: 2, r1: 4, g: 600, l0: 0.4, l1: 0.8 });
    if (gh.hp <= 0) {
      gh.alive = false;
      gh.respawn = RESPAWN_S;
      shreds++;
      startImpact(gh.x, gh.y, SHRED_IMPACT_S, SHRED_STOP_S, now);
      shake = 14;
      play('shred');
      play('boom');
      burst(gh.x, gh.y, 70, { v0: 150, v1: 600, colours: [0xffffff, 0xe8ecf2, 0x1d2340], r0: 4, r1: 9, g: 500, l0: 1, l1: 1.9 });
      pop('ビリビリッ', W / 2, H * (139 / 700), 36, 0xffffff, 0x000000, true, 1.3, 0.08);
      pop('GHOSTED BACK', W / 2, H * (189 / 700), 32, JOBS_GREEN, 0x000000, false, 1.5, -0.08);
    }
  };

  const report = () => {
    const d = host.dataset;
    d.state = gh.alive ? (gh.rise < 1 ? 'rising' : 'alive') : 'shredded';
    d.hp = String(Math.max(0, gh.hp));
    d.gold = String(goldLeft);
    d.hits = String(hits);
    d.throws = String(throws);
    d.shreds = String(shreds);
    d.flying = String(stars.length);
    d.phasing = gh.phasing > 0 ? '1' : '0';
    d.phaseIn = gh.phaseIn.toFixed(2);
    d.ghosterX = String(Math.round(gh.x));
    d.ghosterY = String(Math.round(gh.y));
    d.impactFrames = String(impactFrames);
  };

  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
    last = now;
    const dt = now < stopUntil ? 0 : realDt;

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
      if (gh.rise < 1) gh.rise = Math.min(1, gh.rise + dt * 1.5);
    } else {
      gh.respawn -= dt;
      if (gh.respawn <= 0) {
        Object.assign(gh, { hp: GHOSTER_HP, alive: true, rise: 0, phasing: 0, phaseIn: FIRST_PHASE_S });
        stuckLayer.removeChildren().forEach((c) => c.destroy());
        goldLeft = gold;
        pop('AGAIN', W / 2, H * 0.2, 20, 0xffffff, 0x000000, false, 1);
      }
    }

    for (const s of stars) {
      s.vy += GRAVITY * u * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.view.rotation += SPIN * dt;
      s.view.position.set(s.x, s.y);
      const solid = gh.alive && gh.rise >= 1 && gh.phasing <= 0;
      if (solid && Math.abs(s.x - gh.x) < 48 * u && Math.abs(s.y - gh.y + 10 * u) < 90 * u) {
        hit(s, now);
        s.view.destroy();
        s.view = null as unknown as Graphics;
      } else if (s.y < -60 || s.x < -60 || s.x > W + 60 || s.y > H + 60) {
        s.view.destroy();
        s.view = null as unknown as Graphics;
      }
    }
    stars = stars.filter((s) => s.view);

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

    for (const p of pops) {
      p.t += dt;
      const grow = p.t < 0.12 ? lerp(1.9, 1, easeOutBack(p.t / 0.12)) : 1;
      p.view.scale.set(grow);
      p.view.y -= 18 * u * dt;
      p.view.alpha = p.t > p.life * 0.7 ? clamp(1 - (p.t - p.life * 0.7) / (p.life * 0.3)) : 1;
      if (p.t >= p.life) p.view.destroy();
    }
    pops = pops.filter((p) => p.t < p.life);

    // Draw the Ghoster where it is now: faint while it phases, jolted by a recoil.
    ghost.visible = gh.alive;
    ghost.alpha = gh.phasing > 0 ? 0.22 : 1;
    ghost.position.set(gh.x + (gh.recoil ? (Math.random() * 8 - 4) * gh.recoil * u : 0), gh.y - gh.recoil * 6 * u);
    bar.clear();
    if (gh.alive) {
      bar.roundRect(barX, barY, barW, 8 * u, 4 * u).fill({ color: 0x000000, alpha: 0.5 });
      bar.roundRect(barX, barY, (barW * Math.max(0, gh.hp)) / GHOSTER_HP, 8 * u, 4 * u).fill(JOBS_GREEN);
    }
    goldText.text = `GOLD LEFT ×${goldLeft}`;
    hint.visible = gh.alive && hits === 0 && stars.length === 0 && throws === 0;

    // The impact frame: the first half in negative, the second in black and white, spokes from the hit.
    impact.clear();
    if (now < impactUntil) {
      const invert = impactUntil - now > impactLen / 2;
      ink.matrix = inkMatrix(invert);
      scene.filters = [ink];
      rays(impact, impactAt.x, impactAt.y, invert ? 0xffffff : 0x000000, 34, 70 * u, Math.hypot(W, H));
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
    downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
  };
  const onUp = (e: PointerEvent) => {
    sound.unlock();
    const d = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    if (!d || e.type === 'pointercancel') return;
    // The flick's speed in phone units per second, then back to pixels.
    const v = throwFromFlick((e.clientX - d.x) / u, (e.clientY - d.y) / u, (performance.now() - d.t) / 1000);
    const shot = nextThrow(goldLeft);
    goldLeft = shot.goldLeft;
    const view = drawStar(new Graphics(), { gold: shot.gold });
    view.scale.set(0.6 * u);
    view.position.set(e.clientX, e.clientY);
    flying.addChild(view);
    stars.push({ view, x: e.clientX, y: e.clientY, vx: v.vx * u, vy: v.vy * u, gold: shot.gold });
    throws++;
    play('whoosh');
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  report();
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      host.removeEventListener('pointerdown', onDown);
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

