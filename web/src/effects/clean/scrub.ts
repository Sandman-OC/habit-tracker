import { ColorMatrixFilter, Container, Graphics } from 'pixi.js';
import { rays } from '../burst.ts';
import { DeformBody } from '../fight/body.ts';
import type { FighterDef, Mood } from '../fight/fighter.ts';
import { createImpact, HEAVY_HIT, LIGHT_HIT, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Loop, Sound } from '../sound.ts';
import { ARMOUR, drawClaw, drawCrown, drawJunk, drawScorch, drawSponge, drawSprayBottle, drawTyrant, GOLD, SHINE_BLUE, sparkle, SPARKLE_WHITE, TYRANT_OUTLINE, type TyrantFace } from './art.ts';
import { ACID_S, ACID_STAGES, acidStage, CELL_PX, cleanPatches, cleanShare, newGrime, POLISH_AT, polished, scrub, SPRITZ_AT, type AcidStage, type Grime } from './rules.ts';

/**
 * Scrub Down: grime covers the screen and the Dust Tyrant, a crowned heap of
 * clutter, sits under it. Scrub back and forth to wipe the grime; each patch
 * of screen wiped clean knocks a piece of junk off its armour. At 70% clean
 * the grime stops and a bottle of cleaner slides in: a tap sprays it three
 * times, and the Tyrant's long, ugly reaction plays out (rules.ts names the
 * stages) until it is a puddle that evaporates into sparkle. Then it returns
 * under fresh grime. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock through the impact kit
 * (impact.ts), so a test that controls the page clock can step it frame by
 * frame, and the spritzes' freezes hold everything but the impact frames.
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

/** The finale's white flash fades over this long. */
const FLASH_S = 0.45;
/** Fresh grime spreads back over this long when the Tyrant returns. */
const REGRIME_S = 0.6;
/** The cleaner bottle slides in over this long. */
const BOTTLE_IN_S = 0.55;
/** A scrubbing squeak for every this many pixels of travel that wipes grime. */
const SQUEAK_EVERY_PX = 70;
/** Each smudge's strength at full grime: overlapping, they hide the room but let the Tyrant's outline show through. */
const GRIME_ALPHA = 0.55;
/** At least this long between two ポイッ words, a little under one word's 0.8 s life. */
const POI_GAP_S = 0.6;
const TAUNTS = ['Mess is a lifestyle.', 'Laundry can wait. Forever.', 'I am the floordrobe.', 'Tomorrow. Always tomorrow.'];

/**
 * The Tyrant on the fight's bending mesh, for its reaction. The mesh wants
 * its drawing inside 0..width by 0..height with the feet at the bottom
 * centre; the Tyrant's own (0, 0) goes at (MESH_FEET_X, MESH_FEET_Y) so the
 * fluff below its floor line still fits. Its moods carry the three faces it
 * pulls once sprayed; its crown comes off the mesh so it can slide away.
 */
const MESH_W = 300;
const MESH_H = 212;
const MESH_FEET_X = 150;
const MESH_FEET_Y = 194;
const MOOD_FACE: Record<Mood, TyrantFace> = { idle: 'howl', hurt: 'shriek', ko: 'gurgle' };
const FACE_MOOD: Record<Exclude<TyrantFace, 'grin'>, Mood> = { howl: 'idle', shriek: 'hurt', gurgle: 'ko' };
const TYRANT_MESH: FighterDef = {
  name: 'The Dust Tyrant',
  width: MESH_W,
  height: MESH_H,
  draw(g, mood) {
    g.translateTransform(MESH_FEET_X, MESH_FEET_Y);
    drawTyrant(g, MOOD_FACE[mood], false);
  },
  zones: { head: { x: 150, y: 90, r: 60 }, body: { x: 30, y: 40, w: 240, h: 140 }, legs: { x: 30, y: 160, w: 240, h: 50 } },
  taunts: [],
  winLine: '',
};

/** How it writhes in each stage: seconds between spasms, how hard each throws its body, and how far it jerks sideways in pixels. */
const SPASMS: Partial<Record<AcidStage, { gap: [number, number]; force: [number, number]; jerk: number }>> = {
  howl: { gap: [0.22, 0.6], force: [0.7, 1.2], jerk: 14 },
  writhe: { gap: [0.09, 0.45], force: [0.9, 1.6], jerk: 24 },
  burn: { gap: [0.16, 0.6], force: [0.6, 1.2], jerk: 16 },
  gurgle: { gap: [0.35, 1.1], force: [0.25, 0.55], jerk: 6 },
};
/** Foam bubbles and smoke puffs a second in each stage. */
const FOAM_RATE: Partial<Record<AcidStage, number>> = { spray: 8, howl: 14, writhe: 20, burn: 34, gurgle: 16, puddle: 28 };
const SMOKE_RATE: Partial<Record<AcidStage, number>> = { howl: 6, writhe: 10, burn: 24, gurgle: 12, puddle: 14 };
/** The steps it sags and shrinks by as it burns: seconds after the spray, then its height and width against its full size. */
const SAG_STEPS = [
  { at: 7.9, y: 0.88, x: 1.04 },
  { at: 8.9, y: 0.78, x: 1.08 },
  { at: 9.9, y: 0.68, x: 1.12 },
  { at: 11.3, y: 0.6, x: 1.15 },
] as const;
/** Seconds after the spray that the crown starts to slide off. */
const CROWN_SLIDE_AT = 4.6;
/** The words that pop up as each stage starts. */
const STAGE_WORDS: Partial<Record<AcidStage, string>> = { howl: 'ギャアアアッ', writhe: 'ジュウウウ', burn: 'ジュワァァ', gurgle: 'ゴボゴボ…', puddle: 'ベチャッ' };
const stageAt = (s: AcidStage) => ACID_STAGES.find((x) => x.stage === s)!.at;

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
  /** A drip of sludge ends where it lands on the floor. */
  floor?: number;
}

interface Floater {
  view: Container;
  x: number;
  age: number;
  life: number;
  vy: number;
  pop: number;
  shake: number;
}

/** A bubble of foam stuck to the body (on: true, in the Tyrant's units) or sitting on the puddle (in screen pixels). */
interface Bubble {
  on: boolean;
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  age: number;
  life: number;
  seed: number;
  colour: number;
  alpha: number;
}

interface Claw {
  g: Graphics;
  side: -1 | 1;
  phase: number;
  period: number;
  scratchIn: number;
}

interface Scratch {
  x: number;
  y: number;
  dir: number;
  age: number;
}

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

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

  // The world is what the impact kit punches and shakes: the room, the Tyrant, the grime and the bits.
  // The flash, words and HUD stay on top of it, readable through a freeze.
  const world = new Container();
  const scene = new Container();
  const grimeG = new Graphics();
  const fx = new Container();
  world.addChild(scene, grimeG, fx);
  const impact = createImpact({ host, scene: world, W, H, sound });
  const vignette = new Graphics();
  const flash = new Graphics().rect(-30, -30, W + 60, H + 60).fill(0xffffff);
  flash.alpha = 0;
  const words = new Container();
  const hud = new Container();
  stage.addChild(world, impact.layer, vignette, flash, words, hud);

  // ---- A room: a wall, skirting and floorboards, drawn past every edge so a shake never shows the page behind. ----
  const edge = 60;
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
  const scratchG = new Graphics();
  const puddleG = new Graphics();
  scene.addChild(room, scratchG, puddleG);

  // ---- The Dust Tyrant and its armour of junk ----
  // The heap and its junk are about 270 wide and 210 tall: fit it to a third of the height, within the width.
  const tyrantScale = Math.min((H * 0.3) / 210, (W * 0.8) / 270);
  const feetX = W / 2;
  const feetY = floorY + 18 * u;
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
  tyrant.position.set(feetX, feetY);
  tyrant.scale.set(tyrantScale);
  const shadow = new Graphics().ellipse(0, 0, 130 * tyrantScale, 14 * tyrantScale).fill({ color: 0x000000, alpha: 0.35 });
  shadow.position.set(feetX, floorY + 20 * u);

  // Its body once sprayed: the same heap on the bending mesh, with the scorch and pits laid over it on the same grid.
  const body = new DeformBody(app, TYRANT_MESH);
  const scorch = body.addSkin((g) => {
    g.translateTransform(MESH_FEET_X, MESH_FEET_Y);
    drawScorch(g, false);
  });
  const pits = body.addSkin((g) => {
    g.translateTransform(MESH_FEET_X, MESH_FEET_Y);
    drawScorch(g, true);
  });
  // The mesh's view stands on the drawing's bottom edge, MESH_H - MESH_FEET_Y units below the Tyrant's own feet.
  const bodyY = feetY + (MESH_H - MESH_FEET_Y) * tyrantScale;
  body.view.position.set(feetX, bodyY);
  body.view.visible = false;
  const crown = new Graphics();
  drawCrown(crown, 0, 158);
  crown.visible = false;
  const claws: Claw[] = ([-1, 1] as const).map((side) => {
    const g = new Graphics();
    drawClaw(g, 60);
    g.visible = false;
    return { g, side, phase: Math.random(), period: rand(0.55, 0.95), scratchIn: 0 };
  });
  const foamG = new Graphics();
  const smokeG = new Graphics();
  const mistG = new Graphics();
  scene.addChild(shadow, ...claws.map((c) => c.g), tyrant, body.view, foamG, crown, smokeG, mistG);

  // ---- The cleaner bottle, off the right edge until the grime stops ----
  const bottleS = 46 * u;
  const bottle = new Container();
  const bottleG = new Graphics();
  drawSprayBottle(bottleG, bottleS);
  bottle.addChild(bottleG);
  // Aimed down at the Tyrant's chest from above its right shoulder.
  const nozzleAt = { x: W * 0.6, y: floorY - 262 * tyrantScale };
  const aimAt = { x: feetX, y: floorY - 120 * tyrantScale };
  const aim = Math.atan2(aimAt.y - nozzleAt.y, aimAt.x - nozzleAt.x);
  bottle.rotation = aim - Math.PI;
  bottle.visible = false;
  const sprayWord = bigText('SPRAY', Math.min(W * 0.11, 44), 0xeafff0, 0x1b6b3a, 6);
  sprayWord.position.set(clamp(nozzleAt.x - 70 * u, sprayWord.width / 2 + 8, W - sprayWord.width / 2 - 8), nozzleAt.y - 50 * u);
  sprayWord.visible = false;
  world.addChild(bottle);
  hud.addChild(sprayWord);

  // A sickly green edge that pulses while it suffers.
  for (let i = 0; i < 10; i++) vignette.rect(i * 9 * u, i * 9 * u, W - i * 18 * u, H - i * 18 * u).stroke({ width: 9 * u, color: 0x3d5a1e, alpha: 0.05 + 0.03 * (10 - i) });
  vignette.alpha = 0;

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
  type Phase = 'grimy' | 'bottle' | 'acid' | 'returning';
  let phase: Phase = 'grimy';
  let worldS = 0;
  let phaseAge = 0;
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
  let inked: ColorMatrixFilter | null = null;
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const spokes = new Graphics();
  rays(spokes, 0, 0, SHINE_BLUE, 26, 40 * u, Math.hypot(W, H));
  spokes.visible = false;
  fx.addChild(spokes);

  // The reaction's state.
  let acidT = 0;
  let acidAt: AcidStage | null = null;
  let spritzes = 0;
  let squeeze = 0;
  let flinch = 0;
  let scream: Loop | null = null;
  let nextSpasm = 0;
  let jerkX = 0;
  let jerkR = 0;
  let face: TyrantFace = 'grin';
  let faceFlickerUntil = 0;
  let sagX = 1;
  let sagY = 1;
  let sagStep = 0;
  let collapseFrom = { x: 1, y: 1 };
  let crownState: 'on' | 'sliding' | 'off' = 'on';
  const crownFly = { x: 0, y: 0, vx: 0, vy: 0, vr: 0, bounced: false };
  let puddleR = 0;
  let puddleA = 0;
  const bubbles: Bubble[] = [];
  const puffs: Puff[] = [];
  const mist: Puff[] = [];
  const scratches: Scratch[] = [];
  let foamDue = 0;
  let smokeDue = 0;
  let dripDue = 0;

  const play = (cue: Cue) => sound.layer([{ cue, at: 0 }]);

  const floatText = (text: string, size: number, fill: number, stroke: number, x: number, y: number, life: number, opts: { jp?: boolean; vy?: number; pop?: number; rot?: number; shake?: number } = {}) => {
    const t = bigText(text, size, fill, stroke, size * 0.16, opts.jp ? JAPANESE : HEAVY);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    const cx = clamp(x, half, W - half);
    view.position.set(cx, y);
    view.rotation = opts.rot ?? (Math.random() - 0.5) * 0.3;
    words.addChild(view);
    const pop = Math.min(opts.pop ?? 1.6, Math.max(1, (W - 12) / t.width));
    floaters.push({ view, x: cx, age: 0, life, vy: opts.vy ?? -30, pop, shake: (opts.shake ?? 0) * u });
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
    const p = fx.toLocal(at);
    tyrant.removeChild(g);
    g.scale.set(tyrantScale);
    g.position.set(p.x, p.y);
    fx.addChild(g);
    const side = p.x < W / 2 ? -1 : 1;
    bits.push({ g, x: p.x, y: p.y, vx: side * (160 + Math.random() * 140) * u, vy: -(280 + Math.random() * 160) * u, vr: side * 9, gravity: 1100 * u, age: 0, life: 1.6 });
    spawn(p.x, p.y, 4, 'scrap', 200);
    if (quiet) return;
    spawn(p.x, p.y, 8, 'sparkle', 260);
    // One toss word at a time: a fast scrub cleaning several patches in a row would pile them on top of each other.
    if (worldS - lastPoiAt < POI_GAP_S) return play('knock');
    lastPoiAt = worldS;
    floatText('ポイッ', Math.min(W * 0.08, 30), SPARKLE_WHITE, 0x2a6bd0, p.x, p.y - 30 * u, 0.8, { jp: true });
    impact.shake(4);
    play('knock');
  };

  /** A point on the Tyrant, in its own units from its feet, in the world's pixels: on the bent mesh once it is sprayed. */
  const onTyrant = (x: number, y: number) => {
    if (!body.view.visible) return world.toLocal(tyrant.toGlobal({ x, y }));
    return world.toLocal(body.view.toGlobal(body.track(x + MESH_FEET_X, y + MESH_FEET_Y)));
  };

  /** The Tyrant's silhouette in one colour, for the impact frames. */
  const tyrantInk = (g: Graphics, colour: number) => {
    const pts: number[] = [];
    for (let i = 0; i < TYRANT_OUTLINE.length; i += 2) {
      const p = onTyrant(TYRANT_OUTLINE[i]!, TYRANT_OUTLINE[i + 1]!);
      pts.push(p.x, p.y);
    }
    g.poly(pts).fill(colour);
  };

  /** 70% clean: whatever junk is left flies off, the grime stops and the cleaner bottle slides in. */
  const bringBottle = () => {
    phase = 'bottle';
    phaseAge = 0;
    polishes++;
    finger = null;
    for (let i = 0; i < armour.length; i++) if (armour[i]!.parent === tyrant) knockOff(i, true);
    knocked = armour.length;
    impact.shake(8);
    bottle.visible = true;
    sprayWord.visible = true;
    floatText('Wait. Is that cleaner?', Math.min(W * 0.042, 17), 0xffe0b0, 0x000000, W * 0.42, floorY - 212 * tyrantScale, 2, { vy: -10, pop: 1.2, rot: 0 });
    sound.layer([
      { cue: 'knock', at: 0 },
      { cue: 'whoosh', at: 120 },
    ]);
  };

  const startSpray = () => {
    phase = 'acid';
    phaseAge = 0;
    acidT = 0;
    acidAt = null;
    spritzes = 0;
    sprayWord.visible = false;
  };

  /** One spritz: the trigger pulls, mist bursts from the nozzle onto the Tyrant, the grime left dissolves. */
  const spritz = (n: number) => {
    spritzes = n + 1;
    squeeze = 1;
    flinch = 1;
    const nozzle = world.toLocal(bottle.toGlobal({ x: 0, y: 0 }));
    for (let i = 0; i < 46; i++) {
      const g = new Graphics().circle(0, 0, rand(1.5, 3.5) * u).fill(i % 3 ? 0xeafff0 : 0x9ef0b8);
      const a = aim + rand(-0.2, 0.2);
      const v = rand(700, 1150) * u;
      g.position.set(nozzle.x, nozzle.y);
      fx.addChild(g);
      bits.push({ g, x: nozzle.x, y: nozzle.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: 0, gravity: 80 * u, age: 0, life: rand(0.2, 0.32) });
    }
    for (let i = 0; i < 7; i++) {
      const p = onTyrant(rand(-110, 110), rand(-180, -40));
      mist.push({ x: p.x, y: p.y, vx: rand(-20, 20) * u, vy: rand(-25, 5) * u, r: rand(16, 34) * u, grow: 14 * u, age: 0, life: rand(0.9, 1.5), seed: Math.random() * 9, colour: i % 2 ? 0xd8ffe6 : 0xaef2c4, alpha: 0.4 });
    }
    // The cleaner takes the rest of the grime with it, a third a spritz.
    for (let k = 0; k < grime.dirt.length; k++) grime.dirt[k] = n === SPRITZ_AT.length - 1 ? 0 : Math.max(0, grime.dirt[k]! - 0.4);
    grimeChanged = true;
    const preset: ImpactPreset = n === SPRITZ_AT.length - 1 ? HEAVY_HIT : LIGHT_HIT;
    impact.hit(preset, { at: onTyrant(0, -110), silhouette: tyrantInk, tint: 0x9ef0b8 });
    play('spritz');
    if (n === SPRITZ_AT.length - 1) play('sizzle');
    floatText(n === SPRITZ_AT.length - 1 ? 'シューッ!' : 'シュッ', Math.min(W * (0.07 + n * 0.02), 26 + n * 8), 0xeafff0, 0x1b6b3a, nozzle.x - 40 * u, nozzle.y - 30 * u, 0.7, { jp: true, vy: -20, pop: 1.5 });
  };

  const setFace = (f: TyrantFace) => {
    face = f;
    if (f !== 'grin' && body.currentMood !== FACE_MOOD[f]) body.setMood(FACE_MOOD[f]);
  };

  /** What happens as each stage of the reaction begins. */
  const enterStage = (s: AcidStage) => {
    acidAt = s;
    const word = STAGE_WORDS[s];
    const top = onTyrant(0, -200);
    if (word) floatText(word, Math.min(W * (s === 'howl' ? 0.15 : 0.1), s === 'howl' ? 60 : 40), s === 'puddle' ? 0xd8d8d0 : 0xeafff0, s === 'howl' ? 0x5a0d0d : 0x2b3b1a, W / 2, Math.max(o.hudTop + 50, top.y - 30 * u), s === 'howl' ? 2.2 : 1.6, { jp: true, vy: -6, pop: 1.8, shake: s === 'gurgle' || s === 'puddle' ? 1 : 5 });
    if (s === 'howl') {
      // The grin tears open: the heap gives way to its bending body, and the scream begins.
      tyrant.visible = false;
      body.view.visible = true;
      body.view.rotation = 0;
      body.view.scale.set(tyrantScale);
      crown.visible = true;
      crownState = 'on';
      setFace('howl');
      body.punch({ x: 150, y: 60, dir: { x: 0, y: -1 }, force: 1.4 }, performance.now());
      setFace('howl');
      impact.hit(LIGHT_HIT, { at: onTyrant(0, -60), silhouette: tyrantInk, tint: 0x9ef0b8 });
      scream = sound.scream();
      nextSpasm = 0.3;
    } else if (s === 'writhe') {
      for (const c of claws) c.g.visible = true;
    } else if (s === 'gurgle') {
      setFace('gurgle');
    } else if (s === 'puddle') {
      collapseFrom = { x: sagX, y: sagY };
      for (const c of claws) c.g.visible = false;
      impact.hit(HEAVY_HIT, { at: { x: feetX, y: floorY }, silhouette: tyrantInk, tint: 0xb8b4aa });
      sound.layer([
        { cue: 'slump', at: 0 },
        { cue: 'fizz', at: 500 },
      ]);
    } else if (s === 'sparkle') {
      scream?.stop();
      scream = null;
      flash.alpha = 1;
      spokes.position.set(feetX, floorY - 20 * u);
      spokes.visible = true;
      spawn(feetX, floorY - 10 * u, 46, 'sparkle', 520);
      floatText('キラーン', Math.min(W * 0.16, 64), SPARKLE_WHITE, 0x2a6bd0, W / 2, H * 0.3, 1.6, { jp: true, vy: -8, pop: 1.8, rot: -0.12 });
      floatText('SPOTLESS', Math.min(W * 0.1, 40), 0xffffff, 0x1d3f7a, W / 2, H * 0.3 + 64 * u, 1.6, { vy: -8, pop: 1.5, rot: 0 });
      sound.layer([
        { cue: 'polish', at: 0 },
        { cue: 'kiran', at: 60 },
        { cue: 'sparkle', at: 140 },
      ]);
    }
  };

  const comeBack = () => {
    phase = 'returning';
    phaseAge = 0;
    knocked = 0;
    acidAt = null;
    scream?.stop();
    scream = null;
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
    tyrant.visible = true;
    tyrant.alpha = 1;
    tyrant.rotation = 0;
    body.view.visible = false;
    crown.visible = false;
    crown.alpha = 1;
    crownState = 'on';
    for (const c of claws) c.g.visible = false;
    scratches.length = 0;
    bubbles.length = 0;
    puffs.length = 0;
    mist.length = 0;
    puddleR = 0;
    puddleA = 0;
    sagX = 1;
    sagY = 1;
    sagStep = 0;
    jerkX = 0;
    jerkR = 0;
    face = 'grin';
    shadow.visible = true;
    shadow.scale.set(1);
    bottle.visible = false;
    vignette.alpha = 0;
    floatText('FRESH GRIME', Math.min(W * 0.07, 28), 0xffe0b0, 0x3d352c, W / 2, H * 0.24, 1.4, { vy: -10, pop: 1.4, rot: 0 });
  };

  // ---- Input: a finger anywhere scrubs where it moves; once the bottle is out, a tap sprays ----
  const toLocal = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    if (phase === 'bottle') {
      if (phaseAge >= BOTTLE_IN_S) startSpray();
      return;
    }
    // While it reacts, and while it comes back, a tap does nothing.
    if (phase !== 'grimy' || finger) return;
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

  /** The reaction, one frame of `dt` game seconds. */
  const react = (dt: number, now: number) => {
    acidT += dt;
    while (spritzes < SPRITZ_AT.length && acidT >= SPRITZ_AT[spritzes]!) spritz(spritzes);
    const s = acidStage(acidT);
    if (s === null) {
      comeBack();
      return;
    }
    if (s !== acidAt) enterStage(s);

    // The bottle recoils on each spritz and slides away once the howl starts.
    squeeze = Math.max(0, squeeze - dt * 5);
    bottleG.clear();
    drawSprayBottle(bottleG, bottleS, squeeze);
    const awayP = clamp((acidT - stageAt('howl') - 0.4) / 0.5);
    bottle.position.set(nozzleAt.x + Math.cos(aim) * -14 * u * squeeze + easeIn(awayP) * W * 0.5, nozzleAt.y + Math.sin(aim) * -14 * u * squeeze);
    if (awayP >= 1) bottle.visible = false;

    // Before the howl it only flinches under the spray, still grinning.
    if (s === 'spray') {
      flinch = Math.max(0, flinch - dt * 4);
      tyrant.scale.set(tyrantScale * (1 + 0.12 * flinch), tyrantScale * (1 - 0.15 * flinch));
      tyrant.rotation = 0.08 * flinch * Math.sin(acidT * 60);
    }

    // Spasms: uneven, sudden throws of its body, each jerking it sideways and twisting it.
    const sp = SPASMS[s];
    if (sp && body.view.visible) {
      nextSpasm -= dt;
      if (nextSpasm <= 0) {
        nextSpasm = rand(sp.gap[0], sp.gap[1]);
        const a = Math.random() * Math.PI * 2;
        body.punch({ x: rand(60, 240), y: rand(30, 180), dir: { x: Math.cos(a), y: Math.sin(a) }, force: rand(sp.force[0], sp.force[1]) }, now);
        jerkX = (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1) * sp.jerk * u;
        jerkR = (Math.random() < 0.5 ? -1 : 1) * rand(0.3, 1) * (sp.jerk / 100);
        impact.shake(sp.jerk / 5);
        if (s !== 'gurgle' && Math.random() < (s === 'writhe' ? 0.7 : 0.35)) faceFlickerUntil = acidT + rand(0.12, 0.4);
      }
    }
    // Writhing it mostly shrieks, flickering back to the howl; howling and burning, the other way round.
    const flicker = acidT < faceFlickerUntil;
    if (s === 'writhe') setFace(flicker ? 'howl' : 'shriek');
    else if (s === 'howl' || s === 'burn') setFace(flicker ? 'shriek' : 'howl');
    else if (s === 'gurgle' || s === 'puddle') setFace('gurgle');
    jerkX *= Math.exp(-9 * dt);
    jerkR *= Math.exp(-7 * dt);

    // Sagging and shrinking in steps as it burns, then collapsing flat.
    while (sagStep < SAG_STEPS.length && acidT >= SAG_STEPS[sagStep]!.at) {
      sagStep++;
      body.punch({ x: 150, y: 20, dir: { x: 0, y: 1 }, force: 0.45 }, now);
      impact.shake(7);
      play('deflate');
    }
    const target = sagStep > 0 ? SAG_STEPS[sagStep - 1]! : { x: 1, y: 1 };
    sagY += (target.y - sagY) * (1 - Math.exp(-14 * dt));
    sagX += (target.x - sagX) * (1 - Math.exp(-14 * dt));
    if (s === 'puddle') {
      const q = easeIn(clamp((acidT - stageAt('puddle')) / 0.55));
      sagY = lerp(collapseFrom.y, 0.05, q);
      sagX = lerp(collapseFrom.x, 1.8, q);
      if (q >= 1) body.view.visible = false;
    }
    const squirm = s === 'gurgle' ? 0.015 * Math.sin(acidT * 17) : s === 'spray' || s === 'puddle' ? 0 : 0.05 * Math.sin(acidT * 13) + 0.035 * Math.sin(acidT * 7.7 + 1);
    body.update(dt, now, squirm);
    body.view.position.set(feetX + jerkX, bodyY);
    body.view.rotation = jerkR + (s === 'gurgle' ? 0 : 0.05 * Math.sin(acidT * 5.3));
    body.view.scale.set(tyrantScale * sagX, tyrantScale * sagY);
    shadow.scale.set(sagX, 1);
    shadow.visible = s !== 'puddle' && s !== 'sparkle';
    scorch.alpha = clamp((acidT - 3.2) / 3.5);
    pits.alpha = clamp((acidT - stageAt('burn') - 0.3) / 2.6);

    // The crown slides off its head and clatters to the floor.
    if (crownState === 'on') {
      const at = onTyrant(0, -158);
      crown.position.set(at.x, at.y);
      crown.rotation = body.view.rotation;
      crown.scale.set(tyrantScale);
      if (acidT >= CROWN_SLIDE_AT) {
        crownState = 'sliding';
        Object.assign(crownFly, { x: at.x, y: at.y, vx: 110 * u, vy: -70 * u, vr: 2.6, bounced: false });
        play('whoosh');
      }
    } else if (crownState === 'sliding') {
      crownFly.vy += 1300 * u * dt;
      crownFly.x += crownFly.vx * dt;
      crownFly.y += crownFly.vy * dt;
      crown.rotation += crownFly.vr * dt;
      const rest = floorY + 22 * u;
      if (crownFly.y >= rest) {
        crownFly.y = rest;
        if (!crownFly.bounced) {
          crownFly.bounced = true;
          crownFly.vy = -crownFly.vy * 0.3;
          crownFly.vx *= 0.5;
          crownFly.vr *= 0.4;
          play('clank');
        } else {
          crownState = 'off';
          crown.rotation = 1.3;
        }
      }
      crown.position.set(crownFly.x, crownFly.y);
    }
    if (s === 'sparkle') crown.alpha = Math.max(0, crown.alpha - dt * 2);

    // Claws scrabbling at the floor, each on its own uneven rhythm, scoring it as they drag back.
    for (const c of claws) {
      if (!c.g.visible) continue;
      const weak = s === 'gurgle' ? 0.4 : 1;
      c.phase += dt / (c.period / weak);
      if (c.phase >= 1) {
        c.phase -= 1;
        c.period = rand(0.5, 1);
      }
      const p = c.phase;
      const reach = 0.45 + 0.85 * weak * (p < 0.3 ? easeOut(p / 0.3) : 1 - (p - 0.3) / 0.7);
      const base = onTyrant(c.side * 96, -8);
      c.g.position.set(base.x, base.y);
      c.g.scale.set(c.side * tyrantScale * sagX * reach, tyrantScale * Math.max(0.6, sagY));
      c.g.rotation = c.side * 0.12;
      c.scratchIn -= dt;
      if (p > 0.3 && c.scratchIn <= 0) {
        c.scratchIn = 0.07;
        const tip = world.toLocal(c.g.toGlobal({ x: 74, y: 0 }));
        scratches.push({ x: tip.x, y: Math.max(tip.y, floorY + 6 * u), dir: c.side, age: 0 });
        if (scratches.length > 48) scratches.shift();
      }
    }

    // Foam bubbling up on it, smoke curling off it, sludge dripping from it.
    const step = (rate: number | undefined, due: number, make: () => void) => {
      let d = due + (rate ?? 0) * dt;
      while (d >= 1) {
        make();
        d -= 1;
      }
      return d;
    };
    const onPuddle = s === 'puddle' || !body.view.visible;
    foamDue = step(FOAM_RATE[s], foamDue, () => {
      if (onPuddle) bubbles.push({ on: false, x: feetX + rand(-1, 1) * puddleR * 0.85, y: floorY + 20 * u + rand(-1, 1) * puddleR * 0.18, r: rand(3, 8) * u, age: 0, life: rand(0.3, 0.8) });
      else bubbles.push({ on: true, x: rand(-110, 110), y: rand(-160, -12), r: rand(3, 9), age: 0, life: rand(0.4, 1.1) });
      if (Math.random() < 0.15) play('bubbles');
    });
    smokeDue = step(SMOKE_RATE[s], smokeDue, () => {
      const p = onPuddle ? { x: feetX + rand(-1, 1) * puddleR * 0.7, y: floorY + 16 * u } : onTyrant(rand(-100, 100), rand(-170, -60));
      puffs.push({ x: p.x, y: p.y, vx: rand(-15, 15) * u, vy: -rand(40, 75) * u, r: rand(6, 12) * u, grow: rand(14, 26) * u, age: 0, life: rand(1.6, 2.6), seed: Math.random() * 9, colour: Math.random() < 0.5 ? 0xe4e4e0 : 0xbdbdb8, alpha: 0.42 });
    });
    dripDue = step(s === 'burn' || s === 'gurgle' ? 5 : 0, dripDue, () => {
      const p = onTyrant(rand(-110, 110), rand(-70, -20));
      const g = new Graphics().ellipse(0, 0, 3 * u, 5 * u).fill(0x9a9a92);
      g.position.set(p.x, p.y);
      fx.addChild(g);
      bits.push({ g, x: p.x, y: p.y, vx: 0, vy: 20 * u, vr: 0, gravity: 700 * u, age: 0, life: 2, floor: floorY + 18 * u });
    });

    // The puddle under it: growing as it melts, flat and wide once it collapses, then evaporating.
    const grow = s === 'burn' ? lerp(10, 60, (acidT - stageAt('burn')) / (stageAt('gurgle') - stageAt('burn'))) : s === 'gurgle' ? lerp(60, 90, (acidT - stageAt('gurgle')) / (stageAt('puddle') - stageAt('gurgle'))) : s === 'puddle' ? lerp(90, 160, easeOut(clamp((acidT - stageAt('puddle')) / 0.6))) : s === 'sparkle' ? lerp(160, 30, easeIn(clamp((acidT - stageAt('sparkle')) / (ACID_S - stageAt('sparkle'))))) : 0;
    puddleR = grow * tyrantScale;
    puddleA = s === 'sparkle' ? 1 - clamp((acidT - stageAt('sparkle')) / (ACID_S - stageAt('sparkle') - 0.1)) : grow > 0 ? 1 : 0;
    if (s === 'sparkle' && Math.random() < dt * 30) spawn(feetX + rand(-1, 1) * puddleR * 0.8, floorY + 16 * u, 1, 'sparkle', 120);

    vignette.alpha = s === 'howl' ? 0.7 : s === 'writhe' || s === 'burn' ? 1 : s === 'gurgle' ? 0.55 : s === 'puddle' ? 0.3 : 0;
    vignette.alpha *= 0.65 + 0.35 * Math.sin(acidT * 9);
  };

  const drawReaction = (dt: number) => {
    // Scratches on the floor fade over three seconds.
    scratchG.clear();
    for (let i = scratches.length - 1; i >= 0; i--) {
      const sc = scratches[i]!;
      sc.age += dt;
      if (sc.age > 3) {
        scratches.splice(i, 1);
        continue;
      }
      for (let k = -1; k <= 1; k++) scratchG.moveTo(sc.x, sc.y + k * 4 * u).lineTo(sc.x - sc.dir * 16 * u, sc.y + k * 4 * u + 2 * u).stroke({ width: 2, color: 0x2a1d10, alpha: 0.8 * (1 - sc.age / 3) });
    }

    puddleG.clear();
    if (puddleR > 0 && puddleA > 0) {
      const cy = floorY + 20 * u;
      const wob = 1 + 0.04 * Math.sin(acidT * 7);
      puddleG.ellipse(feetX, cy, puddleR * wob, puddleR * 0.2).fill({ color: 0x5a5750, alpha: puddleA });
      puddleG.ellipse(feetX, cy - 2 * u, puddleR * 0.92 * wob, puddleR * 0.16).fill({ color: 0x7d7a72, alpha: puddleA });
      puddleG.ellipse(feetX - puddleR * 0.3, cy - puddleR * 0.06, puddleR * 0.25, puddleR * 0.04).fill({ color: 0xb8b4aa, alpha: puddleA * 0.8 });
    }

    foamG.clear();
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]!;
      b.age += dt;
      if (b.age >= b.life + 0.12 || (b.on && !body.view.visible)) {
        bubbles.splice(i, 1);
        continue;
      }
      const p = b.on ? onTyrant(b.x, b.y) : { x: b.x, y: b.y };
      const r = b.on ? b.r * tyrantScale * Math.min(sagX, 1.1) : b.r;
      if (b.age < b.life) {
        const rr = r * easeOut(clamp(b.age / (b.life * 0.6)));
        foamG.circle(p.x, p.y, rr).fill({ color: 0xeaffef, alpha: 0.9 }).stroke({ width: 1.5, color: 0x8fd0a6, alpha: 0.9 });
        foamG.circle(p.x - rr * 0.35, p.y - rr * 0.35, rr * 0.25).fill(0xffffff);
      } else {
        // The pop: a thin ring opening out.
        const q = (b.age - b.life) / 0.12;
        foamG.circle(p.x, p.y, r * (1 + q)).stroke({ width: 1.5, color: 0xeaffef, alpha: 1 - q });
      }
    }

    const drawPuffs = (list: Puff[], g: Graphics) => {
      g.clear();
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        p.age += dt;
        if (p.age >= p.life) {
          list.splice(i, 1);
          continue;
        }
        p.x += (p.vx + Math.sin(p.age * 3 + p.seed) * 24 * u) * dt;
        p.y += p.vy * dt;
        const q = p.age / p.life;
        const r = p.r + p.grow * q * 2;
        const a = p.alpha * (1 - q) * Math.min(1, p.age * 8);
        // Three rings, faintest outside, so a puff has a soft edge rather than a disc's.
        g.circle(p.x, p.y, r).fill({ color: p.colour, alpha: a * 0.35 });
        g.circle(p.x + r * 0.08, p.y - r * 0.06, r * 0.72).fill({ color: p.colour, alpha: a * 0.45 });
        g.circle(p.x - r * 0.06, p.y + r * 0.04, r * 0.42).fill({ color: p.colour, alpha: a * 0.6 });
      }
    };
    drawPuffs(puffs, smokeG);
    drawPuffs(mist, mistG);
  };

  const frame = () => {
    const now = performance.now();
    const f = impact.update(now);
    const dt = Math.min(0.05, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    worldS += dt;
    phaseAge += dt;
    if (f.ink !== inked) {
      world.filters = f.ink ? [f.ink] : [];
      inked = f.ink;
    }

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
      if (polished(grime)) bringBottle();
    } else if (phase === 'bottle') {
      const p = clamp(phaseAge / BOTTLE_IN_S);
      bottle.position.set(nozzleAt.x + (1 - easeOutBack(p)) * W * 0.6, nozzleAt.y);
      sprayWord.alpha = p < 1 ? 0 : 0.6 + 0.4 * Math.sin(worldS * 6);
      sprayWord.scale.set(p < 1 ? 1 : 1 + 0.06 * Math.sin(worldS * 6));
      // It cowers from the bottle, trembling.
      tyrant.rotation = -0.06 + 0.02 * Math.sin(worldS * 40);
    } else if (phase === 'acid') {
      react(dt, now);
      cleanNow = cleanShare(grime);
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
    drawReaction(phase === 'acid' ? dt : realDt);

    // The Tyrant breathes and sways while it stands under the grime.
    if (phase === 'grimy') {
      tyrant.scale.set(tyrantScale * (1 + 0.015 * Math.sin(worldS * 2.4)), tyrantScale * (1 - 0.015 * Math.sin(worldS * 2.4)));
      tyrant.rotation = 0.03 * Math.sin(worldS * 1.3);
      tauntIn -= dt;
      if (tauntIn <= 0) {
        tauntIn = 5;
        floatText(TAUNTS[tauntIndex++ % TAUNTS.length]!, Math.min(W * 0.042, 17), 0xffe0b0, 0x000000, W / 2, floorY - 250 * tyrantScale, 1.8, { vy: -12, pop: 1.2, rot: 0 });
      }
    }

    // The finale's flash and its rays.
    if (flash.alpha > 0) flash.alpha = Math.max(0, flash.alpha - realDt / FLASH_S);
    if (spokes.visible) {
      spokes.rotation += realDt * 0.4;
      spokes.alpha = clamp(1 - (acidT - stageAt('sparkle')) / 1.2);
      if (phase !== 'acid' || spokes.alpha <= 0) spokes.visible = false;
    }

    sponge.visible = finger !== null;
    if (finger) {
      sponge.position.set(finger.x, finger.y);
      sponge.rotation = Math.sin(worldS * 30) * 0.12;
    }

    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life || (b.floor !== undefined && b.y >= b.floor)) {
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
      const fl = floaters[i]!;
      fl.age += realDt;
      const p = fl.age / fl.life;
      if (p >= 1) {
        fl.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      fl.view.y += fl.vy * realDt;
      fl.view.x = fl.x + (Math.random() * 2 - 1) * fl.shake;
      fl.view.scale.set(p < 0.15 ? lerp(fl.pop, 1, easeOutBack(p / 0.15)) : 1);
      fl.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    barFill.clear();
    if (cleanNow > 0.005) barFill.roundRect(W / 2 - barW / 2, barY, barW * cleanNow, 12, 6).fill(cleanNow >= POLISH_AT ? GOLD : SHINE_BLUE);
    barText.text = `CLEAN ${Math.floor(cleanNow * 100)}%`;
    hint.visible = !scrubbedYet && phase === 'grimy';
    hint.alpha = 0.6 + 0.4 * Math.sin(worldS * 4);

    app.render();

    host.dataset.state = phase;
    host.dataset.stage = phase === 'acid' ? (acidAt ?? '') : '';
    host.dataset.clean = cleanNow.toFixed(2);
    host.dataset.patches = String(patchesClean);
    // The junk still worn and drawn on the Tyrant, read from the drawing itself so a test sees what the screen shows.
    host.dataset.junk = String(tyrant.visible ? armour.filter((g) => g.parent === tyrant && g.visible).length : 0);
    host.dataset.polishes = String(polishes);
    host.dataset.scrubbing = finger ? '1' : '0';
    host.dataset.bottle = bottle.visible ? '1' : '0';
    host.dataset.spritzes = String(spritzes);
    host.dataset.face = face;
    host.dataset.crown = phase === 'acid' ? crownState : 'on';
    // How tall it stands against its full height: 0 once it is a puddle.
    host.dataset.sag = (body.view.visible ? sagY : phase === 'acid' && (acidAt === 'puddle' || acidAt === 'sparkle') ? 0 : 1).toFixed(2);
    host.dataset.scorch = scorch.alpha.toFixed(2);
    host.dataset.flash = flash.alpha > 0.5 ? '1' : '0';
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
      scream?.stop();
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
