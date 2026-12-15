import { Container, Graphics } from 'pixi.js';
import { bigText, clamp, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp, verticalGradient } from '../kit.ts';
import { createImpact, FINISHER_HIT, HEAVY_HIT, LIGHT_HIT } from '../impact.ts';
import type { Sound } from '../sound.ts';
import { drawBug, drawBugInk, drawFlames, drawWok, drawWokInk } from './art.ts';
import { bugAt, BUGS_TO_UNTANGLE, FLICK_S, flickAt, MAX_BUGS, morphOf, REKNOT_S, SNAP_HOLD_S, SPAWN_EVERY_S, STRANDS, strandShape, type Point, type TangleBox } from './rules.ts';

/**
 * Bug Fry vs the Spaghetti Code: a knotted tangle of noodle-like code lines
 * with eyes. Bugs crawl out of it; a tap on one flicks it into the flaming
 * wok at the bottom, where it fries. Each bug fried pulls one strand loose;
 * the twelfth snaps the whole tangle into straight lines of code with a
 * flash. A couple of seconds later it knots up again. No score, no timer.
 *
 * Every hit lands through the impact kit (impact.ts): a tap on a bug is a
 * Light hit, a bug landing in the wok a Heavy one with a flame column, and
 * the twelfth a Finisher whose slow motion whips the strands straight.
 * Bugs, flicks, strands, flames and sparks move on the kit's world time, so
 * they stop in a freeze; words and the white flash move on real time.
 *
 * Time comes from requestAnimationFrame's clock, as in the other games, so
 * a test that controls the page clock can step it frame by frame.
 */

export interface FryOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface Fry {
  stop(): void;
}

/** World seconds the flame column stands over the wok after a bug lands. */
const COLUMN_S = 0.7;

/** Noodle colours with a tint of code syntax highlighting, strand by strand. */
const STRAND_COLOURS = [0xffe7a0, 0xc8ff9e, 0xffd0ec, 0xa8e8ff, 0xfff3c4, 0xffc38a] as const;

interface Bug {
  id: number;
  x: number;
  y: number;
  heading: number;
  speed: number;
  step: number;
  g: Graphics;
  /** Set once a tap has flicked it toward the wok. */
  flying: { from: Point; age: number } | null;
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
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

export async function startFry(o: FryOptions): Promise<Fry> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const minSide = Math.min(W, H);
  const k = minSide / 393;

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout: the tangle up top, bugs in the middle, the wok at the bottom. ----
  const box: TangleBox = { cx: W / 2, cy: H * 0.34, r: Math.min(W * 0.34, H * 0.19) };
  const ww = Math.min(W * 0.58, 250);
  // Set left of the middle, so the handle stays on screen.
  const wok = { x: W / 2 - ww * 0.14, y: H * 0.85 };
  const mouth = { x: wok.x, y: wok.y + ww * 0.05 };
  const field = { left: 24, right: W - 24, top: 100, bottom: H * 0.68 };
  const bugR = 11 * k;

  const scene = new Container();
  const back = new Container();
  const tangle = new Graphics();
  const face = new Graphics();
  const flames = new Graphics();
  const wokG = new Graphics();
  drawWok(wokG, wok.x, wok.y, ww);
  const bugLayer = new Container();
  const fx = new Container();
  const flash = new Graphics().rect(0, 0, W, H).fill(0xffffff);
  flash.alpha = 0;
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, tangle, face, flames, wokG, bugLayer, fx);
  const impact = createImpact({ host, scene, W, H, sound });
  // Words and the HUD stay over the impact frames, readable through a freeze.
  stage.addChild(scene, impact.layer, flash, words, hud);

  // A night-time code editor: dark purple, faint lines of code in the background.
  back.addChild(
    verticalGradient(W, H, [
      [0, '#120822'],
      [0.7, '#1d0d33'],
      [1, '#2a0f1a'],
    ]),
  );
  const editor = new Graphics();
  for (let i = 0; i < 30; i++) {
    const y = 96 + i * 22;
    const x = 18 + ((i * 5) % 4) * 14;
    editor.roundRect(x, y, 40 + ((i * 37) % 160), 5, 2.5).fill({ color: 0x8a6bd1, alpha: 0.12 });
  }
  back.addChild(editor);

  // ---- HUD: title and the strand pips ----
  const title = bigText('BUG FRY', Math.min(W * 0.06, 24), 0xffffff, 0x000000, 4);
  title.anchor.set(0, 0.5);
  title.position.set(16, 30);
  const sub = bigText('vs THE SPAGHETTI CODE', Math.min(W * 0.032, 13), 0xd7b8ff, 0x000000, 3);
  sub.anchor.set(0, 0.5);
  sub.position.set(18, 54);
  const pips = new Graphics();
  const hint = bigText('TAP A BUG', Math.min(W * 0.05, 20), 0xffffff, 0x000000, 4);
  hint.position.set(W / 2, H * 0.62);
  hud.addChild(title, sub, pips, hint);

  // ---- State ----
  type Phase = 'playing' | 'snapped' | 'knotting';
  let phase: Phase = 'playing';
  let fried = 0;
  let snaps = 0;
  let friedEver = 0;
  let misses = 0;
  let world = 0;
  let holdLeft = 0;
  let spawnIn = 0.4;
  let flareLeft = 0;
  let columnLeft = 0;
  let snapFxPending = false;
  let inked: unknown = null;
  let nextId = 1;
  let look: Point = { x: W / 2, y: H * 0.6 };
  let stopped = false;
  const morphs = Array.from({ length: STRANDS }, () => 0);
  const bugs: Bug[] = [];
  const bits: Bit[] = [];
  const floaters: Floater[] = [];

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    const pop = Math.min(opts.pop ?? 1.8, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -30, pop });
  };

  /** Clean bits only, as chosen for every activity: white sparks, paper scraps and steam, never blood. */
  const spawnBits = (x: number, y: number, n: number, s: { v0: number; v1: number; colours: number[]; r0: number; r1: number; gravity: number; life: number; shape: 'spark' | 'scrap' | 'puff'; up?: boolean }) => {
    for (let i = 0; i < n; i++) {
      const a = s.up ? -Math.PI * (0.15 + Math.random() * 0.7) : Math.random() * Math.PI * 2;
      const v = lerp(s.v0, s.v1, Math.random()) * k;
      const r = lerp(s.r0, s.r1, Math.random()) * k;
      const g = new Graphics();
      if (s.shape === 'spark') g.poly([0, -r * 3, r * 0.5, 0, 0, r * 3, -r * 0.5, 0]);
      else if (s.shape === 'scrap') g.rect(-r, -r * 0.7, r * 2, r * 1.4);
      else g.circle(0, 0, r);
      g.fill({ color: s.colours[i % s.colours.length]!, alpha: s.shape === 'puff' ? 0.5 : 1 });
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: s.gravity, life: s.life * (0.7 + Math.random() * 0.6), age: 0, spin: (Math.random() - 0.5) * 10 });
    }
  };

  const spawnBug = () => {
    // Out of a random point on a strand still knotted, heading away from the knot's middle.
    const strand = Math.floor(Math.random() * STRANDS);
    const pts = strandShape(strand, morphs[strand]!, box);
    const p = pts[Math.floor(Math.random() * pts.length)]!;
    const g = new Graphics();
    bugLayer.addChild(g);
    bugs.push({
      id: nextId++,
      x: clamp(p.x, field.left, field.right),
      y: clamp(p.y, field.top, field.bottom),
      heading: Math.atan2(p.y - box.cy, p.x - box.cx) + (Math.random() - 0.5) * 0.6,
      speed: lerp(40, 70, Math.random()) * k,
      step: Math.random() * 6,
      g,
      flying: null,
    });
  };

  /** The tangle's strands as they stand, in one colour: the Finisher's silhouette. */
  const tangleInk = (g: Graphics, colour: number) => {
    for (let i = 0; i < STRANDS; i++) {
      strandShape(i, morphs[i]!, box).forEach((p, j) => (j === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.stroke({ width: 8 * k, color: colour, cap: 'round', join: 'round' });
    }
  };

  /** The wok with the flame column rising out of it, in one colour: the Heavy hit's silhouette. */
  const wokInk = (g: Graphics, colour: number) => {
    drawWokInk(g, wok.x, wok.y, ww, colour);
    const cw = ww * 0.16;
    g.moveTo(mouth.x - cw, wok.y)
      .quadraticCurveTo(mouth.x - cw * 1.4, wok.y - ww * 0.7, mouth.x, wok.y - ww * 1.35)
      .quadraticCurveTo(mouth.x + cw * 1.4, wok.y - ww * 0.7, mouth.x + cw, wok.y)
      .closePath()
      .fill(colour);
  };

  const fry = (b: Bug) => {
    b.g.destroy();
    bugs.splice(bugs.indexOf(b), 1);
    const last = phase === 'playing' && fried + 1 >= BUGS_TO_UNTANGLE;
    // The twelfth's landing is the Finisher alone (snap below), not a Heavy hit cut short by it.
    if (!last) {
      flareLeft = 0.4;
      columnLeft = COLUMN_S;
      impact.hit(HEAVY_HIT, { at: { x: mouth.x, y: mouth.y - ww * 0.1 }, silhouette: wokInk });
      spawnBits(mouth.x, mouth.y - ww * 0.05, 36, { v0: 220, v1: 640, colours: [0xffffff, 0xfff6d0], r0: 1.4, r1: 3, gravity: 300, life: 0.6, shape: 'spark', up: true });
      spawnBits(mouth.x, mouth.y - ww * 0.1, 10, { v0: 30, v1: 90, colours: [0xffffff], r0: 9, r1: 18, gravity: -40, life: 1.1, shape: 'puff', up: true });
      floatText('ジュワァッ', Math.min(W * 0.15, 60), 0xffffff, 0x6a1fd0, mouth.x + (Math.random() - 0.5) * ww * 0.3, wok.y - ww * 0.85, 1.1, { jp: true, pop: 2.2 });
      sound.layer([
        { cue: 'fry', at: 0 },
        { cue: 'sizzle', at: 40 },
      ]);
    }
    if (phase !== 'playing') return;
    fried++;
    friedEver++;
    if (fried >= BUGS_TO_UNTANGLE) snap();
  };

  const snap = () => {
    phase = 'snapped';
    snaps++;
    holdLeft = SNAP_HOLD_S;
    flareLeft = 0.4;
    impact.hit(FINISHER_HIT, { at: { x: box.cx, y: box.cy }, silhouette: tangleInk, tint: 0xffd34d });
    // The twang lands as the freeze lets go and the strands start to whip.
    sound.layer([{ cue: 'untangle', at: FINISHER_HIT.freezeMs }]);
    snapFxPending = true;
    // Every bug still crawling pops into white sparks and paper scraps, held still by the freeze.
    for (const b of bugs.filter((q) => !q.flying)) {
      spawnBits(b.x, b.y, 10, { v0: 80, v1: 260, colours: [0xffffff, 0xf4efe2, 0xd7b8ff], r0: 2, r1: 4, gravity: 500, life: 0.9, shape: 'scrap' });
      b.g.destroy();
      bugs.splice(bugs.indexOf(b), 1);
    }
  };

  /** The snap's flash, burst and words, once the Finisher's freeze lets go. */
  const snapFx = () => {
    flash.alpha = 1;
    spawnBits(box.cx, box.cy, 60, { v0: 200, v1: 700, colours: [0xffffff, 0xfff6d0], r0: 1.5, r1: 3.2, gravity: 0, life: 0.6, shape: 'spark' });
    floatText('スパッ', Math.min(W * 0.17, 66), 0xffffff, 0x6a1fd0, W / 2, box.cy - box.r * 0.2, 2.2, { jp: true, vy: -10, pop: 2.2, rot: -0.1 });
    floatText('UNTANGLED', Math.min(W * 0.075, 30), 0xffd34d, 0x3a0d6b, W / 2, box.cy + box.r * 0.55, 2.4, { vy: -6, pop: 1.6, rot: 0 });
  };

  // ---- Input: a tap on a bug flicks it into the wok ----
  const onDown = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    // Into the scene's own coordinates, through the camera punch and shake.
    const local = scene.toLocal({ x: e.clientX - r.left, y: e.clientY - r.top });
    const p = { x: local.x, y: local.y };
    look = p;
    const hit = phase === 'playing' ? bugAt(p, bugs.filter((b) => !b.flying)) : null;
    if (hit) {
      // The freeze holds the bug where it was caught; the flick starts as world time moves again.
      hit.flying = { from: { x: hit.x, y: hit.y }, age: 0 };
      const turn = hit.g.rotation;
      impact.hit(LIGHT_HIT, { at: { x: hit.x, y: hit.y }, silhouette: (g, colour) => drawBugInk(g, hit.x, hit.y, bugR * 1.4, turn, colour) });
      spawnBits(hit.x, hit.y, 14, { v0: 140, v1: 380, colours: [0xffffff], r0: 1.2, r1: 2.4, gravity: 0, life: 0.3, shape: 'spark' });
      sound.layer([{ cue: 'flick', at: 0 }]);
    } else {
      misses++;
      const ring = new Graphics().circle(0, 0, 16 * k).stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
      ring.position.set(p.x, p.y);
      fx.addChild(ring);
      bits.push({ g: ring, x: p.x, y: p.y, vx: 0, vy: 0, gravity: 0, life: 0.25, age: 0, spin: 0 });
      sound.layer([{ cue: 'whiff', at: 0 }]);
    }
  };
  host.addEventListener('pointerdown', onDown);

  let raf = 0;
  const frame = () => {
    const f = impact.update(performance.now());
    const dt = Math.min(0.05, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    world += dt;
    if (f.ink !== inked) {
      scene.filters = f.ink ? [f.ink] : [];
      inked = f.ink;
    }
    if (snapFxPending && !impact.frozen()) {
      snapFxPending = false;
      snapFx();
    }

    // ---- Phases: straight code holds, then knots back up ----
    if (phase === 'snapped') {
      holdLeft -= dt;
      if (holdLeft <= 0) {
        phase = 'knotting';
        holdLeft = REKNOT_S;
        fried = 0;
        floatText('IT KNOTS UP AGAIN', Math.min(W * 0.05, 20), 0xffffff, 0x3a0d6b, W / 2, box.cy + box.r * 1.25, 1.4, { vy: -8, pop: 1.3, rot: 0 });
        sound.layer([{ cue: 'whoosh', at: 0 }]);
      }
    } else if (phase === 'knotting') {
      holdLeft -= dt;
      if (holdLeft <= 0) {
        phase = 'playing';
        spawnIn = 0.3;
      }
    }

    // ---- The strands ease toward their straightness ----
    const ease = phase === 'snapped' ? 18 : phase === 'knotting' ? 3 / REKNOT_S : 8;
    for (let i = 0; i < STRANDS; i++) {
      const target = phase === 'snapped' ? 1 : phase === 'knotting' ? 0 : morphOf(i, fried);
      morphs[i]! += (target - morphs[i]!) * Math.min(1, dt * ease);
    }
    tangle.clear();
    const wobble = phase === 'playing' ? 1 : 0;
    for (let i = 0; i < STRANDS; i++) {
      const pts = strandShape(i, morphs[i]!, box);
      const colour = STRAND_COLOURS[i % STRAND_COLOURS.length]!;
      const path = (g: Graphics) => {
        pts.forEach((p, j) => {
          const w = wobble * (1 - morphs[i]!) * Math.sin(world * 2.4 + j * 0.6 + i) * 2.5 * k;
          if (j === 0) g.moveTo(p.x, p.y + w);
          else g.lineTo(p.x, p.y + w);
        });
      };
      path(tangle);
      tangle.stroke({ width: 9 * k, color: 0x2a0b17, cap: 'round', join: 'round' });
      path(tangle);
      tangle.stroke({ width: 6 * k, color: colour, cap: 'round', join: 'round' });
    }

    // ---- The face: angry eyes on the knot, watching the last tap; gone while it is straight ----
    face.clear();
    const straightness = morphs.reduce((a, m) => a + m, 0) / STRANDS;
    // Loose strands alone never pass about 0.41; the face goes only as the snap straightens everything.
    if (straightness < 0.7) {
      face.alpha = clamp(1 - (straightness - 0.42) / 0.28);
      for (const side of [-1, 1]) {
        const ex = box.cx + side * box.r * 0.3;
        const ey = box.cy - box.r * 0.12;
        const er = box.r * 0.2;
        face.circle(ex, ey, er).fill(0xffffff).stroke({ width: 3 * k, color: 0x000000 });
        const a = Math.atan2(look.y - ey, look.x - ex);
        face.circle(ex + Math.cos(a) * er * 0.45, ey + Math.sin(a) * er * 0.45, er * 0.45).fill(0x000000);
        face.moveTo(ex - side * er * 1.1, ey - er * 1.5).lineTo(ex + side * er * 0.9, ey - er * 0.95).stroke({ width: 5 * k, color: 0x000000, cap: 'round' });
      }
    }

    // ---- Bugs crawl out while it is knotted ----
    if (phase === 'playing') {
      spawnIn -= dt;
      if (spawnIn <= 0 && bugs.filter((b) => !b.flying).length < MAX_BUGS) {
        spawnBug();
        spawnIn = SPAWN_EVERY_S;
      }
    }
    for (const b of [...bugs]) {
      // The twelfth bug's landing snaps the tangle and clears the bugs still crawling, mid-loop.
      if (!bugs.includes(b)) continue;
      b.g.clear();
      if (b.flying) {
        b.flying.age += dt;
        const p = flickAt(b.flying.from, mouth, b.flying.age);
        b.x = p.x;
        b.y = p.y;
        drawBug(b.g, bugR, b.step);
        b.g.rotation += dt * 18;
        b.g.scale.set(lerp(1, 0.7, b.flying.age / FLICK_S));
        b.g.position.set(b.x, b.y);
        if (b.flying.age >= FLICK_S) fry(b);
        continue;
      }
      b.heading += Math.sin(world * 1.7 + b.id * 2.3) * dt * 1.6;
      b.x += Math.cos(b.heading) * b.speed * dt;
      b.y += Math.sin(b.heading) * b.speed * dt;
      // Turn back at the edges of the floor, away from the wok and the title.
      if (b.x < field.left || b.x > field.right) b.heading = Math.PI - b.heading;
      if (b.y < field.top || b.y > field.bottom) b.heading = -b.heading;
      b.x = clamp(b.x, field.left, field.right);
      b.y = clamp(b.y, field.top, field.bottom);
      b.step += dt * 18;
      drawBug(b.g, bugR, b.step);
      b.g.rotation = b.heading + Math.PI / 2;
      b.g.position.set(b.x, b.y);
    }

    // ---- The wok's flames, roaring up for a moment when a bug lands ----
    flareLeft = Math.max(0, flareLeft - dt);
    columnLeft = Math.max(0, columnLeft - dt);
    flames.clear();
    drawFlames(flames, wok.x, wok.y, ww, world, 0.8 + flareLeft * 3.5);
    // A Heavy landing's flame column: a narrow, tall burst that sinks back into the wok.
    if (columnLeft > 0) drawFlames(flames, mouth.x, wok.y, ww * 0.42, world, 1 + 8 * easeOut(columnLeft / COLUMN_S));

    // ---- Sparks, scraps, steam and words ----
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        b.g.destroy();
        bits.splice(i, 1);
        continue;
      }
      b.vy += b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.g.rotation += b.spin * dt;
      b.g.position.set(b.x, b.y);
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
    flash.alpha = Math.max(0, flash.alpha - realDt * 3.5);

    // ---- HUD: one pip per strand, lit as it comes loose ----
    pips.clear();
    const pipR = 5 * k;
    for (let i = 0; i < STRANDS; i++) {
      const lit = phase === 'snapped' || i < fried;
      pips.circle(18 + pipR + i * pipR * 2.6, 76, pipR).fill(lit ? 0xffd34d : 0x3a2a55).stroke({ width: 1.5, color: 0x000000 });
    }
    hint.visible = friedEver === 0 && phase === 'playing';
    hint.alpha = 0.6 + 0.4 * Math.sin(world * 4);

    app.render();

    const crawling = bugs.filter((b) => !b.flying);
    host.dataset.state = phase;
    host.dataset.fried = String(fried);
    host.dataset.untangled = String(snaps);
    host.dataset.bugs = String(crawling.length);
    host.dataset.flying = String(bugs.length - crawling.length);
    // Where each bug shows on screen, through the camera punch, so a test taps what a player sees.
    host.dataset.bugsAt = crawling
      .map((b) => scene.toGlobal({ x: b.x, y: b.y }))
      .map((q) => `${Math.round(q.x)},${Math.round(q.y)}`)
      .join(' ');
    host.dataset.straight = straightness.toFixed(2);
    host.dataset.flare = flareLeft > 0 ? '1' : '0';
    host.dataset.misses = String(misses);
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.fried = '0';
  host.dataset.untangled = '0';
  host.dataset.bugs = '0';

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
