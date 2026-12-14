import { Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { bigText, clamp, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { ARMOUR, drawJunk, drawSponge, drawTyrant, GOLD, SHINE_BLUE, sparkle, SPARKLE_WHITE } from './art.ts';
import { CELL_PX, cleanPatches, cleanShare, newGrime, polished, RETURN_S, scrub, type Grime } from './rules.ts';

/**
 * Scrub Down: grime covers the screen and the Dust Tyrant, a crowned heap of
 * clutter, sits under it. Scrub back and forth to wipe the grime; each patch
 * of screen wiped clean knocks a piece of junk off its armour. At 90% clean a
 * polish flash shines it away, and a few seconds later it returns under fresh
 * grime. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, as in the other activities,
 * so a test that controls the page clock can step it frame by frame.
 */

export interface ScrubOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** The screen's title and close button end here, in pixels; the HUD goes below them. */
  hudTop: number;
  sound: Sound;
}

export interface ScrubGame {
  stop(): void;
}

/** The polish holds still this long before the shine: the hit-stop. */
const POLISH_STOP_S = 0.12;
/** The polish flash's white fades over this long. */
const FLASH_S = 0.45;
/** Fresh grime spreads back over this long when the Tyrant returns. */
const REGRIME_S = 0.6;
/** A scrubbing squeak for every this many pixels of travel that wipes grime. */
const SQUEAK_EVERY_PX = 70;
const MAX_DT = 0.05;
/** Each smudge's strength at full grime: overlapping, they hide the room but let the Tyrant's outline show through. */
const GRIME_ALPHA = 0.55;
/** At least this long between two ポイッ words, a little under one word's 0.8 s life. */
const POI_GAP_S = 0.6;
const TAUNTS = ['Mess is a lifestyle.', 'Laundry can wait. Forever.', 'I am the floordrobe.', 'Tomorrow. Always tomorrow.'];

interface Bit {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  gravity: number;
  age: number;
  life: number;
}

interface Floater {
  view: Container;
  age: number;
  life: number;
  vy: number;
  pop: number;
}

export async function startScrub(o: ScrubOptions): Promise<ScrubGame> {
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

  // The scene sits under the grime; the HUD and words stay on top of it.
  const scene = new Container();
  const grimeG = new Graphics();
  const fx = new Container();
  const words = new Container();
  const hud = new Container();
  const flash = new Graphics().rect(-30, -30, W + 60, H + 60).fill(0xffffff);
  flash.alpha = 0;
  stage.addChild(scene, grimeG, fx, flash, words, hud);

  // ---- A room: a wall, skirting and floorboards, drawn past every edge so a shake never shows the page behind. ----
  const edge = 24;
  const floorY = H * 0.68;
  const room = new Graphics();
  room.rect(-edge, -edge, W + edge * 2, floorY + edge).fill(0x2a3a5a);
  for (let x = -edge; x < W + edge; x += 46 * u) room.rect(x, -edge, 2, floorY + edge).fill({ color: 0xffffff, alpha: 0.04 });
  room.rect(-edge, floorY, W + edge * 2, H - floorY + edge).fill(0x8a6238);
  for (let y = floorY + 26 * u; y < H + edge; y += 26 * u) room.rect(-edge, y, W + edge * 2, 2).fill({ color: 0x5a3e22, alpha: 0.6 });
  room.rect(-edge, floorY - 10 * u, W + edge * 2, 10 * u).fill(0xe8e0d0);
  // A window with the night outside.
  room.roundRect(W * 0.62, H * 0.16, W * 0.28, H * 0.18, 6).fill(0x0b1430).stroke({ width: 6, color: 0xe8e0d0 });
  room.moveTo(W * 0.76, H * 0.16).lineTo(W * 0.76, H * 0.34).stroke({ width: 4, color: 0xe8e0d0 });
  room.circle(W * 0.69, H * 0.21, 8 * u).fill(0xfff2c0);
  scene.addChild(room);

  // ---- The Dust Tyrant and its armour of junk ----
  // The heap and its junk are about 270 wide and 210 tall: fit it to a third of the height, within the width.
  const tyrantScale = Math.min((H * 0.3) / 210, (W * 0.8) / 270);
  const tyrant = new Container();
  const heap = new Graphics();
  drawTyrant(heap);
  tyrant.addChild(heap);
  const armour = ARMOUR.map((a) => {
    const g = new Graphics();
    drawJunk(g, a.kind);
    g.position.set(a.x, a.y);
    g.rotation = a.rot;
    tyrant.addChild(g);
    return g;
  });
  tyrant.position.set(W / 2, floorY + 18 * u);
  tyrant.scale.set(tyrantScale);
  const shadow = new Graphics().ellipse(0, 0, 130 * tyrantScale, 14 * tyrantScale).fill({ color: 0x000000, alpha: 0.35 });
  shadow.position.set(W / 2, floorY + 20 * u);
  scene.addChild(shadow, tyrant);

  // ---- The grime: one smudge per cell, its strength the cell's dirt ----
  const grime: Grime = newGrime(W, H);
  const smudge = Array.from(grime.dirt, () => ({
    c: [0x4a3f33, 0x574a3b, 0x3d352c, 0x5f5446][Math.floor(Math.random() * 4)]!,
    dx: (Math.random() - 0.5) * CELL_PX * 0.5,
    dy: (Math.random() - 0.5) * CELL_PX * 0.5,
    r: CELL_PX * (0.8 + Math.random() * 0.35),
  }));
  let grimeChanged = true;
  const drawGrime = () => {
    grimeG.clear();
    for (let j = 0; j < grime.rows; j++) {
      for (let i = 0; i < grime.cols; i++) {
        const k = j * grime.cols + i;
        const d = grime.dirt[k]!;
        if (d <= 0.02) continue;
        const s = smudge[k]!;
        grimeG.circle((i + 0.5) * CELL_PX + s.dx, (j + 0.5) * CELL_PX + s.dy, s.r).fill({ color: s.c, alpha: GRIME_ALPHA * Math.min(1, d * 1.15) });
      }
    }
  };

  // ---- HUD: how clean the room is, and a hint until the first scrub ----
  const barW = Math.min(W * 0.6, 260);
  const barY = H - 46 * u;
  const barBack = new Graphics().roundRect(W / 2 - barW / 2 - 3, barY - 3, barW + 6, 18, 9).fill({ color: 0x000000, alpha: 0.65 }).stroke({ width: 2, color: 0xffffff, alpha: 0.6 });
  const barFill = new Graphics();
  const barText = bigText('CLEAN 0%', 14, 0xffffff, 0x000000, 3);
  barText.position.set(W / 2, barY - 16);
  const hint = bigText('SCRUB BACK AND FORTH', Math.min(W * 0.05, 20), 0xffffff, 0x000000, 4);
  hint.position.set(W / 2, Math.max(o.hudTop + 40, H * 0.2));
  hud.addChild(barBack, barFill, barText, hint);

  const sponge = new Graphics();
  drawSponge(sponge, 26 * u);
  sponge.visible = false;
  hud.addChild(sponge);

  // ---- State ----
  type Phase = 'grimy' | 'polish' | 'returning';
  let phase: Phase = 'grimy';
  let world = 0;
  let phaseAge = 0;
  let shake = 0;
  let hitStopUntil = 0;
  let polishes = 0;
  let knocked = 0;
  let lastPoiAt = -Infinity;
  let cleanNow = 0;
  let patchesClean = cleanPatches(grime).filter(Boolean).length;
  let wasClean = cleanPatches(grime);
  let squeakIn = SQUEAK_EVERY_PX;
  let scrubbedYet = false;
  let tauntIn = 3;
  let tauntIndex = 0;
  let finger: { id: number; x: number; y: number } | null = null;
  let stopped = false;
  let raf = 0;
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const spokes = new Graphics();
  rays(spokes, 0, 0, SHINE_BLUE, 26, 40 * u, Math.hypot(W, H));
  spokes.visible = false;
  fx.addChild(spokes);

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    const pop = Math.min(opts.pop ?? 1.6, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -30, pop });
  };

  /** Clean bits only, as chosen for every activity: white sparkles and paper scraps, never blood. */
  const spawn = (x: number, y: number, n: number, kind: 'sparkle' | 'scrap', speed: number) => {
    for (let i = 0; i < n; i++) {
      const g = new Graphics();
      if (kind === 'sparkle') {
        sparkle(g, 0, 0, (4 + Math.random() * 7) * u);
        g.fill(i % 3 ? SPARKLE_WHITE : SHINE_BLUE);
      } else {
        const s = (4 + Math.random() * 5) * u;
        g.poly([-s, -s * 0.6, s, -s * 0.8, s * 0.8, s * 0.7, -s * 0.9, s * 0.5]).fill([0xf4efe6, 0xe0d8c8, 0xffffff][i % 3]!);
      }
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7) * u;
      g.position.set(x, y);
      fx.addChild(g);
      bits.push({ g, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'scrap' ? 120 * u : 0), vr: (Math.random() - 0.5) * 10, gravity: kind === 'scrap' ? 520 * u : 60 * u, age: 0, life: kind === 'scrap' ? 1.4 : 0.7 + Math.random() * 0.4 });
    }
  };

  /** A piece of armour flies off the heap, spinning, and falls off the screen. */
  const knockOff = (index: number, quiet: boolean) => {
    const g = armour[index]!;
    const at = tyrant.toGlobal(g.position);
    tyrant.removeChild(g);
    g.scale.set(tyrantScale);
    g.position.set(at.x, at.y);
    fx.addChild(g);
    const side = at.x < W / 2 ? -1 : 1;
    bits.push({ g, x: at.x, y: at.y, vx: side * (160 + Math.random() * 140) * u, vy: -(280 + Math.random() * 160) * u, vr: side * 9, gravity: 1100 * u, age: 0, life: 1.6 });
    spawn(at.x, at.y, 4, 'scrap', 200);
    // The polish throws off whatever is left at once, under its own words and sound.
    if (quiet) return;
    spawn(at.x, at.y, 8, 'sparkle', 260);
    // One toss word at a time: a fast scrub cleaning several patches in a row would pile them on top of each other.
    if (world - lastPoiAt < POI_GAP_S) return play('knock');
    lastPoiAt = world;
    floatText('ポイッ', Math.min(W * 0.08, 30), SPARKLE_WHITE, 0x2a6bd0, at.x, at.y - 30 * u, 0.8, { jp: true });
    shake = Math.max(shake, 4);
    play('knock');
  };

  const polish = (now: number) => {
    phase = 'polish';
    phaseAge = 0;
    polishes++;
    hitStopUntil = now + POLISH_STOP_S * 1000;
    // Whatever junk is left goes with the shine.
    for (let i = 0; i < armour.length; i++) if (armour[i]!.parent === tyrant) knockOff(i, true);
    knocked = armour.length;
    const c = tyrant.toGlobal({ x: 0, y: -90 });
    spokes.position.set(c.x, c.y);
    spokes.visible = true;
    flash.alpha = 1;
    shake = Math.max(shake, 10);
    spawn(c.x, c.y, 46, 'sparkle', 520);
    floatText('キラーン', Math.min(W * 0.16, 64), SPARKLE_WHITE, 0x2a6bd0, W / 2, H * 0.3, 1.6, { jp: true, vy: -8, pop: 1.8, rot: -0.12 });
    floatText('SPOTLESS', Math.min(W * 0.1, 40), 0xffffff, 0x1d3f7a, W / 2, H * 0.3 + 64 * u, 1.6, { vy: -8, pop: 1.5, rot: 0 });
    sound.layer([
      { cue: 'polish', at: 0 },
      { cue: 'kiran', at: 60 },
      { cue: 'sparkle', at: 140 },
    ]);
    host.dataset.polishes = String(polishes);
  };

  const comeBack = () => {
    phase = 'returning';
    phaseAge = 0;
    knocked = 0;
    armour.forEach((g, i) => {
      const a = ARMOUR[i]!;
      const b = bits.find((q) => q.g === g);
      if (b) bits.splice(bits.indexOf(b), 1);
      g.visible = true;
      g.alpha = 1;
      g.scale.set(1);
      g.position.set(a.x, a.y);
      g.rotation = a.rot;
      tyrant.addChild(g);
    });
    tyrant.alpha = 1;
    heap.tint = 0xffffff;
    floatText('FRESH GRIME', Math.min(W * 0.07, 28), 0xffe0b0, 0x3d352c, W / 2, H * 0.24, 1.4, { vy: -10, pop: 1.4, rot: 0 });
  };

  // ---- Input: a finger anywhere scrubs where it moves ----
  const toLocal = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    if (finger) return;
    finger = { id: e.pointerId, ...toLocal(e) };
    host.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!finger || e.pointerId !== finger.id) return;
    const to = toLocal(e);
    if (phase === 'grimy') {
      const off = scrub(grime, finger, to);
      if (off > 0) {
        grimeChanged = true;
        scrubbedYet = true;
        squeakIn -= Math.hypot(to.x - finger.x, to.y - finger.y);
        if (squeakIn <= 0) {
          squeakIn = SQUEAK_EVERY_PX;
          play('scrub');
          spawn(to.x, to.y, 2, 'sparkle', 90);
        }
      }
    }
    finger.x = to.x;
    finger.y = to.y;
  };
  const onUp = (e: PointerEvent) => {
    if (!finger || e.pointerId !== finger.id) return;
    finger = null;
  };
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);

  let last = performance.now();
  const frame = () => {
    const now = performance.now();
    const realDt = Math.min(MAX_DT, (now - last) / 1000);
    last = now;
    const held = now < hitStopUntil;
    const dt = held ? 0 : realDt;
    world += dt;
    phaseAge += dt;

    if (phase === 'grimy' && grimeChanged) {
      cleanNow = cleanShare(grime);
      const patches = cleanPatches(grime);
      patchesClean = patches.filter(Boolean).length;
      // Each patch newly wiped clean knocks the next piece of junk off; one stroke can clean several, which share one word.
      let first = true;
      patches.forEach((p, i) => {
        if (p && !wasClean[i] && knocked < armour.length) {
          knockOff(knocked++, !first);
          first = false;
        }
      });
      wasClean = patches;
      if (polished(grime)) polish(now);
    } else if (phase === 'polish') {
      // The rest of the grime melts away under the shine, and the Tyrant whitens and shrinks to nothing.
      if (dt > 0) {
        for (let k = 0; k < grime.dirt.length; k++) grime.dirt[k] = Math.max(0, grime.dirt[k]! - dt * 2.5);
        grimeChanged = true;
      }
      const p = clamp(phaseAge / 0.9);
      heap.tint = p > 0 ? 0xdff2ff : 0xffffff;
      tyrant.scale.set(tyrantScale * (1 - 0.9 * p * p));
      tyrant.alpha = 1 - p;
      cleanNow = cleanShare(grime);
      if (phaseAge >= RETURN_S) comeBack();
    } else if (phase === 'returning') {
      const p = clamp(phaseAge / REGRIME_S);
      grime.dirt.fill(p);
      grimeChanged = true;
      cleanNow = cleanShare(grime);
      tyrant.scale.set(tyrantScale * lerp(0.4, 1, easeOutBack(p)));
      if (p >= 1) {
        phase = 'grimy';
        wasClean = cleanPatches(grime);
        patchesClean = 0;
      }
    }
    if (grimeChanged) {
      drawGrime();
      grimeChanged = false;
    }

    // The Tyrant breathes and sways while it stands.
    if (phase === 'grimy') {
      tyrant.scale.set(tyrantScale * (1 + 0.015 * Math.sin(world * 2.4)), tyrantScale * (1 - 0.015 * Math.sin(world * 2.4)));
      tyrant.rotation = 0.03 * Math.sin(world * 1.3);
      tauntIn -= dt;
      if (tauntIn <= 0) {
        tauntIn = 5;
        floatText(TAUNTS[tauntIndex++ % TAUNTS.length]!, Math.min(W * 0.042, 17), 0xffe0b0, 0x000000, W / 2, floorY - 250 * tyrantScale, 1.8, { vy: -12, pop: 1.2, rot: 0 });
      }
    }
    shadow.alpha = tyrant.alpha;

    // The polish flash and its rays.
    if (flash.alpha > 0 && !held) flash.alpha = Math.max(0, flash.alpha - realDt / FLASH_S);
    if (spokes.visible) {
      spokes.rotation += realDt * 0.4;
      spokes.alpha = clamp(1 - phaseAge / 1.2);
      if (spokes.alpha <= 0) spokes.visible = false;
    }

    sponge.visible = finger !== null;
    if (finger) {
      sponge.position.set(finger.x, finger.y);
      sponge.rotation = Math.sin(world * 30) * 0.12;
    }

    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        // Armour stays alive for the Tyrant's return; everything else goes.
        if (armour.includes(b.g)) b.g.visible = false;
        else b.g.destroy();
        bits.splice(i, 1);
        continue;
      }
      b.g.visible = true;
      b.vy += b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.g.rotation += b.vr * dt;
      b.g.position.set(b.x, b.y);
      b.g.alpha = clamp(1 - (b.age / b.life - 0.7) / 0.3);
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      f.age += realDt;
      const p = f.age / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y += f.vy * realDt;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    barFill.clear();
    if (cleanNow > 0.005) barFill.roundRect(W / 2 - barW / 2, barY, barW * cleanNow, 12, 6).fill(cleanNow >= 0.9 ? GOLD : SHINE_BLUE);
    barText.text = `CLEAN ${Math.floor(cleanNow * 100)}%`;
    hint.visible = !scrubbedYet && phase === 'grimy';
    hint.alpha = 0.6 + 0.4 * Math.sin(world * 4);

    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - realDt * 40);
    stage.position.set(sx, sy);
    app.render();

    host.dataset.state = phase;
    host.dataset.clean = cleanNow.toFixed(2);
    host.dataset.patches = String(patchesClean);
    // The junk still worn and drawn on the Tyrant, read from the drawing itself so a test sees what the screen shows.
    host.dataset.junk = String(armour.filter((g) => g.parent === tyrant && g.visible).length);
    host.dataset.polishes = String(polishes);
    host.dataset.scrubbing = finger ? '1' : '0';
    host.dataset.flash = flash.alpha > 0.5 ? '1' : '0';
    host.dataset.hitstop = held ? '1' : '0';
    if (!stopped) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // Written before the first frame, so a test whose page clock is paused can see the game has started.
  host.dataset.state = phase;
  host.dataset.polishes = '0';
  host.dataset.junk = String(armour.length);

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
