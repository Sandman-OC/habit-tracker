import { Container, Graphics, Matrix, Sprite, type ColorMatrixFilter, type Text, type Texture } from 'pixi.js';
import { rays } from '../burst.ts';
import { createImpact, FINISHER_HIT, HEAVY_HIT, LIGHT_HIT, type ImpactPreset } from '../impact.ts';
import { bigText, clamp, easeOut, easeOutBack, getPixi, JAPANESE, lerp } from '../kit.ts';
import type { Cue, Sound } from '../sound.ts';
import { DIET_AMBER, drawCraving, drawCravingInk, drawJunk, drawJunkInk, drawPlate } from './junk.ts';
import {
  afterCut,
  chainCut,
  CRAVING_BODY,
  cutFrame,
  CUTS_TO_FINISH,
  cutsThrough,
  isSlash,
  JUNK_RADIUS,
  junkAt,
  lob,
  partVelocities,
  PUFF_S,
  RESPAWN_S,
  slicesBody,
  STAGGER_S,
  STILL_BEAT_S,
  throwGap,
  volleySize,
  type JunkKind,
  type Point,
} from './rules.ts';

/**
 * Craving Cutter: the Craving, a grinning burger-bun imp, hovers over a
 * night kitchen and lobs burgers, fries and doughnuts down at your plate,
 * two or three at a time.
 * Swipe through a piece to cut it: a Light hit from the impact kit freezes
 * the kitchen on the piece's silhouette and the cut line, then the two
 * paper-flat halves part with white sparks; a third cut within a second is a
 * Heavy hit. Ten cuts and the Craving reels dizzy, the kitchen dims and FINISH
 * HIM slams in above its head. One swipe through its body slices it in two
 * along that swipe's own line: a Finisher, a still beat with the cut glowing,
 * then in slow motion the top piece slides off and both fall to the counter.
 * The pieces puff into paper confetti and the Craving puffs back up.
 * No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock through the impact kit's game
 * clock, so a test that controls the page clock can step it frame by frame,
 * and a freeze stops the world while the impact frames play.
 * Positions follow the screen; sizes are the plan's 360 x 700 phone units
 * times u.
 */

export interface CutterOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  /** The screen's title and close button end here, in pixels; the Craving's meter goes below them. */
  hudTop: number;
  sound: Sound;
}

export interface CutterGame {
  stop(): void;
}

const GRAVITY = 420;
/** The sliced pieces fall harder than lobbed junk, so they hit the counter with weight. */
const PIECE_GRAVITY = 1500;
/** A lobbed piece's flight from the Craving's hands to the plate. */
const FLIGHT_S = [1.5, 1.9] as const;
const FIRST_THROW_S = 0.9;
const SPIN = 4;
const MAX_DT = 0.05;
/** The finger's trail: points this recent, in real seconds, are drawn. */
const TRAIL_S = 0.12;
/** World seconds the top piece slides along the cut before it falls: the Finisher's whole slow motion. */
const SLIDE_S = (FINISHER_HIT.slowMs / 1000) * FINISHER_HIT.slowRate;
/** How far the top piece slides along the cut in that time, in phone units. */
const SLIDE_UNITS = 72;
/** World seconds the pieces lie on the counter before they puff into confetti. */
const REST_S = 0.7;
/** If the pieces have not both come to rest by then, they puff anyway. */
const PIECES_MAX_S = 3.5;
const FINISH_RED = 0xe8121c;
const CRUMB = 0xfbe8c4;

/** The slice: the Finisher's 8 frames, then the still beat, all inside one freeze. */
const SLICE_HIT: ImpactPreset = { ...FINISHER_HIT, freezeMs: FINISHER_HIT.freezeMs + STILL_BEAT_S * 1000 };

type CravingState = 'alive' | 'staggering' | 'finish-him' | 'sliced' | 'popped' | 'rising';

interface Junk {
  kind: JunkKind;
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  landY: number;
  /** Dropping away under FINISH HIM: it falls out of play and cannot be cut. */
  drop: boolean;
}

interface Half {
  view: Container;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  t: number;
}

interface Bit {
  view: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  g: number;
  drag: number;
  t: number;
  life: number;
}

interface Pop {
  view: Text;
  t: number;
  life: number;
  rise: number;
}

/** One of the two sliced pieces of the Craving. */
interface Piece {
  view: Container;
  /** Its cream cut face, hidden through the still beat so the Craving still looks whole. */
  face: Graphics;
  /** 1 for the top piece, which slides off along the cut; -1 for the bottom one. */
  side: 1 | -1;
  /** Its outline's points in the Craving's drawing units, to find its lowest point as it turns. */
  hull: Point[];
  /** Its middle in the Craving's drawing units. */
  mid: Point;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vr: number;
  bounces: number;
  rest: boolean;
}

/**
 * One half of a cut piece: the piece's drawing clipped to one side of the
 * cut line, with a white cut edge. Halves flutter as they fall by squashing
 * across the cut, which reads as a flat sheet turning over.
 */
function half(kind: JunkKind, angle: number, side: 1 | -1, u: number): Container {
  const c = new Container();
  const inner = new Container();
  inner.rotation = -angle;
  inner.addChild(drawJunk(new Graphics(), kind));
  const mask = new Graphics().rect(-60, side > 0 ? 0 : -60, 120, 60).fill(0xffffff);
  const edge = new Graphics().moveTo(-24, 0).lineTo(24, 0).stroke({ width: 2.5, color: 0xffffff });
  c.addChild(inner, mask, edge);
  c.mask = mask;
  c.rotation = angle;
  c.scale.set(u);
  return c;
}

/** Where the line through p along d enters and leaves the ellipse body, or null when it misses. */
function chord(p: Point, d: Point, b: typeof CRAVING_BODY): [Point, Point] | null {
  const ox = (p.x - b.x) / b.rx;
  const oy = (p.y - b.y) / b.ry;
  const dx = d.x / b.rx;
  const dy = d.y / b.ry;
  const A = dx * dx + dy * dy;
  const B = 2 * (ox * dx + oy * dy);
  const C = ox * ox + oy * oy - 1;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return null;
  const r = Math.sqrt(disc);
  const t0 = (-B - r) / (2 * A);
  const t1 = (-B + r) / (2 * A);
  return [
    { x: p.x + d.x * t0, y: p.y + d.y * t0 },
    { x: p.x + d.x * t1, y: p.y + d.y * t1 },
  ];
}

export async function startCutter(o: CutterOptions): Promise<CutterGame> {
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

  const scene = new Container();
  const words = new Container();
  const hud = new Container();
  const impact = createImpact({ host, scene, W, H, sound });
  // Words and the HUD stay over the impact frames, readable through a freeze.
  stage.addChild(scene, impact.layer, words, hud);

  // ---- A night kitchen: dark tiles, a counter, the plate on it. ----
  const back = new Graphics();
  const edge = 24;
  const bands = 20;
  for (let i = 0; i < bands; i++) {
    const p = i / (bands - 1);
    const c = (Math.round(lerp(0x1c, 0x2e, p)) << 16) | (Math.round(lerp(0x10, 0x1a, p)) << 8) | Math.round(lerp(0x26, 0x22, p));
    back.rect(-edge, (i * H) / bands - (i === 0 ? edge : 0), W + edge * 2, H / bands + 1 + (i === 0 || i === bands - 1 ? edge : 0)).fill(c);
  }
  const tile = 40 * u;
  for (let x = 0; x < W; x += tile) back.rect(x, 0, 1, H * 0.78).fill({ color: 0xffffff, alpha: 0.04 });
  for (let y = 0; y < H * 0.78; y += tile) back.rect(0, y, W, 1).fill({ color: 0xffffff, alpha: 0.04 });
  const counterY = H * (600 / 700);
  const counterTop = counterY - 8 * u;
  back.rect(-edge, counterTop, W + edge * 2, 10 * u).fill(0x5a3a22);
  back.rect(-edge, counterY, W + edge * 2, H - counterY + edge).fill(0x2a1a10);
  const plate = drawPlate(new Graphics());
  const plateAt = { x: W / 2, y: counterY - 6 * u };
  plate.position.set(plateAt.x, plateAt.y);
  plate.scale.set(1.3 * u);
  // The kitchen dims under FINISH HIM, leaving the Craving lit.
  const dim = new Graphics().rect(-W, -H, W * 3, H * 3).fill(0x000000);
  dim.alpha = 0;
  scene.addChild(back, plate, dim);

  const imp = new Container();
  const impBody = drawCraving(new Graphics());
  const stars = new Graphics();
  imp.addChild(impBody, stars);
  const piecesLayer = new Container();
  const junkLayer = new Container();
  const halvesLayer = new Container();
  const glow = new Graphics();
  const bitsLayer = new Container();
  const trail = new Graphics();
  scene.addChild(imp, piecesLayer, junkLayer, halvesLayer, glow, bitsLayer, trail);

  // ---- HUD: ten slots under the title, one lit per cut. ----
  const meter = new Graphics();
  const slot = 14 * u;
  const meterW = CUTS_TO_FINISH * slot + (CUTS_TO_FINISH - 1) * 4 * u;
  const meterX = W / 2 - meterW / 2;
  const meterY = o.hudTop + 10;
  const hint = bigText('SWIPE TO CUT', 18 * u, 0xffffff, 0x000000, 18 * u * 0.18);
  hint.position.set(W / 2, H * (520 / 700));
  // Big red letters with a white outline, as wide as the phone allows.
  const finishSize = Math.min(48 * u, (W - 40) / 7.8);
  const finishText = bigText('FINISH HIM', finishSize, FINISH_RED, 0xffffff, finishSize * 0.16);
  finishText.visible = false;
  hud.addChild(meter, hint, finishText);

  // ---- State ----
  const hoverY = Math.max(H * 0.24, meterY + 110 * u);
  // Under FINISH HIM the Craving reels a little lower, leaving room for the words over its head.
  const reelY = Math.max(hoverY + 36 * u, o.hudTop + finishSize + 150 * u);
  const cr = { x: W / 2, y: hoverY, t: 0, cuts: 0, state: 'alive' as CravingState, timer: 0, flinch: 0, reel: 0, sway: 0 };
  let junk: Junk[] = [];
  let halves: Half[] = [];
  let bits: Bit[] = [];
  let pops: Pop[] = [];
  let pieces: Piece[] = [];
  let points: { x: number; y: number; t: number }[] = [];
  let chain: number[] = [];
  let nextThrow = FIRST_THROW_S;
  let thrown = 0;
  let cutsTotal = 0;
  let heavies = 0;
  let finishes = 0;
  let landed = 0;
  let realClock = 0;
  let finishAt = 0;
  let raf = 0;
  let stopped = false;
  let finger: (Point & { t: number }) | null = null;
  let inked: ColorMatrixFilter | null = null;
  let sliceTex: Texture | null = null;
  /** The slice: its line in scene coordinates and the world seconds since the freeze let go. */
  let slice: { a: Point; b: Point; d: Point; ga: Point; gb: Point; t: number; released: boolean; restT: number; landedOnce: boolean } | null = null;

  const play = (cue: Cue, at = 0) => sound.layer([{ cue, at }]);

  /** A screen point, from the host's own corner, in the scene's coordinates: through the camera punch and shake. */
  const toScene = (x: number, y: number) => {
    const p = scene.toLocal({ x, y });
    return { x: p.x, y: p.y };
  };
  const toScreen = (p: Point) => scene.toGlobal(p);

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, jp: boolean, life: number, rot = 0, rise = 16) => {
    const t = bigText(text, size * u, fill, stroke, size * u * 0.18, jp ? JAPANESE : undefined);
    t.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    t.rotation = rot;
    words.addChild(t);
    pops.push({ view: t, t: 0, life, rise });
  };

  const bit = (view: Graphics, b: Omit<Bit, 'view' | 't'>) => {
    bitsLayer.addChild(view);
    view.position.set(b.x, b.y);
    bits.push({ view, t: 0, ...b });
  };

  /** White sparks and paper scraps: the clean choice, no blood. */
  const sparks = (x: number, y: number, angle: number, n: number, speed = 1) => {
    for (let i = 0; i < n; i++) {
      const a = angle + (i % 2 ? Math.PI / 2 : -Math.PI / 2) + (Math.random() - 0.5) * 1.1;
      const v = lerp(140, 420, Math.random()) * u * speed;
      const view = new Graphics().rect(-1, -5, 2, 10).fill(0xffffff);
      view.rotation = a + Math.PI / 2;
      bit(view, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: 0, g: 300 * u, drag: 3, life: lerp(0.2, 0.4, Math.random()) });
    }
    const flash = new Graphics();
    rays(flash, 0, 0, 0xffffff, 10, 4 * u, 34 * u * speed);
    bit(flash, { x, y, vx: 0, vy: 0, vr: 0, g: 0, drag: 0, life: 0.12 });
  };

  const confetti = (x: number, y: number, n: number) => {
    const colours = [0xffffff, 0xffe066, 0xff6fae, 0x7fdcff, 0x8cff8c, DIET_AMBER];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = lerp(160, 620, Math.random()) * u;
      const r = lerp(3, 7, Math.random()) * u;
      const view = new Graphics().rect(-r, -r * 0.6, r * 2, r * 1.2).fill(colours[i % colours.length]!);
      view.rotation = Math.random() * Math.PI;
      bit(view, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * u, vr: Math.random() * 16 - 8, g: 360 * u, drag: 1.4, life: lerp(1.4, 2.4, Math.random()) });
    }
  };

  /** Dust kicked up along the counter where a piece lands. */
  const dust = (x: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1;
      const view = new Graphics().circle(0, 0, lerp(7, 14, Math.random()) * u).fill({ color: 0xe8dccb, alpha: 0.55 });
      bit(view, { x: x + dir * lerp(0, 30, Math.random()) * u, y: counterTop - 4 * u, vx: dir * lerp(60, 220, Math.random()) * u, vy: -lerp(20, 90, Math.random()) * u, vr: 0, g: 0, drag: 2.5, life: lerp(0.6, 1.1, Math.random()) });
    }
  };

  /**
   * The cut line for an impact frame: a band in the sheet's background
   * colour splits the silhouette, with a thin white line along its middle.
   * `colour` is the silhouette's; the sheet behind is white when it is black.
   */
  const lineInk = (g: Graphics, colour: number, a: Point, b: Point, gap: number) => {
    const bg = colour === 0x000000 ? 0xffffff : 0x000000;
    g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: gap, color: bg });
    g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: Math.max(2, gap * 0.3), color: 0xffffff });
  };

  const cut = (j: Junk, swipe: Point) => {
    const angle = Math.atan2(swipe.y, swipe.x);
    const [va, vb] = partVelocities({ x: j.vx / u, y: j.vy / u }, swipe);
    for (const [side, v] of [
      [1, vb],
      [-1, va],
    ] as const) {
      const view = half(j.kind, angle, side, u);
      view.position.set(j.x, j.y);
      halvesLayer.addChild(view);
      halves.push({ view, x: j.x, y: j.y, vx: v.x * u, vy: v.y * u, vr: side * 3, t: 0 });
    }
    const turn = j.view.rotation;
    j.view.destroy();
    const c = chainCut(chain, performance.now() / 1000);
    chain = c.chain;
    const reach = 90 * u;
    const ca = { x: j.x - Math.cos(angle) * reach, y: j.y - Math.sin(angle) * reach };
    const cb = { x: j.x + Math.cos(angle) * reach, y: j.y + Math.sin(angle) * reach };
    // The piece's silhouette and the cut line through it; the halves part once the freeze lets go.
    impact.hit(c.heavy ? HEAVY_HIT : LIGHT_HIT, {
      at: { x: j.x, y: j.y },
      silhouette: (g, colour) => {
        g.setTransform(new Matrix().scale(u * 1.15, u * 1.15).rotate(turn).translate(j.x, j.y));
        drawJunkInk(g, j.kind, colour);
        g.resetTransform();
        lineInk(g, colour, ca, cb, 7 * u);
      },
    });
    sparks(j.x, j.y, angle, c.heavy ? 24 : 12, c.heavy ? 1.6 : 1);
    play('slice');
    cutsTotal++;
    if (c.heavy) {
      heavies++;
      pop('ザンッ', j.x, j.y - 46 * u, 38, 0xffffff, 0x000000, true, 0.8, Math.random() * 0.3 - 0.15);
    } else if (cutsTotal % 3 === 1) pop('スパッ', j.x, j.y - 40 * u, 26, 0xffffff, 0x000000, true, 0.5, Math.random() * 0.4 - 0.2);
    if (cr.state !== 'alive') return;
    const r = afterCut(cr.cuts);
    cr.cuts = r.cuts;
    cr.flinch = 1;
    if (r.finishHim) stagger();
  };

  /** Ten cuts: it stops throwing and reels dizzy, the kitchen dims and what is still in the air drops away. */
  const stagger = () => {
    cr.state = 'staggering';
    cr.timer = STAGGER_S;
    cr.reel = 1;
    impBody.clear();
    drawCraving(impBody, true);
    for (const j of junk) j.drop = true;
    // Halves still fluttering down fade out fast, so nothing crosses FINISH HIM's letters.
    for (const h of halves) h.t = Math.max(h.t, 1.3);
    play('dizzy', 120);
  };

  const finishHim = () => {
    cr.state = 'finish-him';
    finishText.visible = true;
    finishAt = realClock;
    impact.shake(14);
    play('finish-drum');
  };

  /** The Craving's middle in its drawing units, on screen. */
  const cravingMid = () => imp.toGlobal({ x: CRAVING_BODY.x, y: CRAVING_BODY.y });

  /**
   * The slice, along the swipe step from a to b (scene coordinates): the
   * Craving is drawn into a texture once and shown twice, each copy under a
   * half-plane mask on its own side of the swipe's line, with a cream crumb
   * face along the cut.
   */
  const sliceCraving = (a: Point, b: Point) => {
    const la = imp.toLocal(a, scene);
    const lb = imp.toLocal(b, scene);
    const { d, n } = cutFrame(la, lb);
    // The line's nearest point to the body's middle: the pieces turn about it.
    const t0 = (CRAVING_BODY.x - la.x) * d.x + (CRAVING_BODY.y - la.y) * d.y;
    const p0 = { x: la.x + d.x * t0, y: la.y + d.y * t0 };
    const ends = chord(p0, d, CRAVING_BODY) ?? [p0, p0];

    const bounds = impBody.getLocalBounds();
    sliceTex = app.renderer.generateTexture({ target: impBody, resolution: app.renderer.resolution * u * 1.25, antialias: true });
    imp.updateLocalTransform();
    const local = imp.localTransform.clone();
    const at = local.apply(p0);
    const big = 400;
    for (const side of [1, -1] as const) {
      const view = new Container();
      const sprite = new Sprite(sliceTex);
      sprite.position.set(bounds.x, bounds.y);
      const sx = n.x * side;
      const sy = n.y * side;
      const mask = new Graphics()
        .poly([p0.x - d.x * big, p0.y - d.y * big, p0.x + d.x * big, p0.y + d.y * big, p0.x + d.x * big + sx * big, p0.y + d.y * big + sy * big, p0.x - d.x * big + sx * big, p0.y - d.y * big + sy * big])
        .fill(0xffffff);
      // The cut face: clean cream bun crumb along the cut, with a few toasted crumbs in it.
      const face = new Graphics();
      const [e0, e1] = ends;
      face.moveTo(e0.x, e0.y).lineTo(e1.x, e1.y).stroke({ width: 16, color: CRUMB, cap: 'round' });
      const len = Math.hypot(e1.x - e0.x, e1.y - e0.y);
      for (let i = 1; i < len / 9; i++) {
        const q = (i * 9) / len;
        const off = ((i * 7) % 5) - 2;
        face.circle(lerp(e0.x, e1.x, q) + sx * (3 + off), lerp(e0.y, e1.y, q) + sy * (3 + off), 1.4 + (i % 3) * 0.5).fill(0xe2b77a);
      }
      face.moveTo(e0.x + sx * 7.5, e0.y + sy * 7.5).lineTo(e1.x + sx * 7.5, e1.y + sy * 7.5).stroke({ width: 1.5, color: 0xd9a35c, alpha: 0.7 });
      view.addChild(sprite, face, mask);
      view.mask = mask;
      view.pivot.set(p0.x, p0.y);
      view.scale.copyFrom(imp.scale);
      view.rotation = imp.rotation;
      view.position.set(at.x, at.y);
      piecesLayer.addChild(view);
      // Its outline: the body's rim on its side of the line, and the cut's two ends.
      const hull: Point[] = [e0, e1];
      for (let i = 0; i < 32; i++) {
        const q = (i / 32) * Math.PI * 2;
        const p = { x: CRAVING_BODY.x + Math.cos(q) * CRAVING_BODY.rx, y: CRAVING_BODY.y + Math.sin(q) * CRAVING_BODY.ry };
        if ((p.x - p0.x) * sx + (p.y - p0.y) * sy > 0) hull.push(p);
      }
      const mid = hull.reduce((m, p) => ({ x: m.x + p.x / hull.length, y: m.y + p.y / hull.length }), { x: 0, y: 0 });
      face.alpha = 0;
      pieces.push({ view, face, side, hull, mid, x: at.x, y: at.y, vx: 0, vy: 0, vr: 0, bounces: 0, rest: false });
    }
    imp.visible = false;
    finishText.visible = false;

    // The line in scene coordinates, across the whole screen.
    const sa = local.apply({ x: p0.x - d.x * 600, y: p0.y - d.y * 600 });
    const sb = local.apply({ x: p0.x + d.x * 600, y: p0.y + d.y * 600 });
    const sd = { x: sb.x - sa.x, y: sb.y - sa.y };
    const sl = Math.hypot(sd.x, sd.y) || 1;
    // The glowing line runs along the cut through the body and a little past it on each side.
    const reach = 0.35 * Math.hypot(ends[1].x - ends[0].x, ends[1].y - ends[0].y) + 24;
    const tA = (ends[0].x - p0.x) * d.x + (ends[0].y - p0.y) * d.y;
    const tB = (ends[1].x - p0.x) * d.x + (ends[1].y - p0.y) * d.y;
    const ga = local.apply({ x: p0.x + d.x * (Math.min(tA, tB) - reach), y: p0.y + d.y * (Math.min(tA, tB) - reach) });
    const gb = local.apply({ x: p0.x + d.x * (Math.max(tA, tB) + reach), y: p0.y + d.y * (Math.max(tA, tB) + reach) });
    slice = { a: sa, b: sb, d: { x: sd.x / sl, y: sd.y / sl }, ga, gb, t: 0, released: false, restT: 0, landedOnce: false };

    const inkMatrix = local.clone();
    impact.hit(SLICE_HIT, {
      at: { x: at.x, y: at.y },
      tint: FINISH_RED,
      silhouette: (g, colour) => {
        g.setTransform(inkMatrix);
        drawCravingInk(g, colour);
        g.resetTransform();
        lineInk(g, colour, sa, sb, 12 * u);
      },
    });
    play('zuba');
    cr.state = 'sliced';
    finishes++;
  };

  const swipeTo = (to: Point & { t: number }) => {
    const from = finger;
    finger = to;
    points.push({ x: to.x, y: to.y, t: realClock });
    if (!from) return;
    // Speed in phone units, so a swipe feels the same on any screen.
    const a = { x: from.x / u, y: from.y / u };
    const b = { x: to.x / u, y: to.y / u };
    if (!isSlash(a, b, (to.t - from.t) / 1000)) return;
    const swipe = { x: b.x - a.x, y: b.y - a.y };
    if (cr.state === 'finish-him') {
      // One swipe through its body is the slice; a swipe that misses does nothing, and FINISH HIM waits.
      if (slicesBody(imp.toLocal(from, scene), imp.toLocal(to, scene), CRAVING_BODY)) sliceCraving(from, to);
      return;
    }
    for (const j of junk) if (!j.drop && cutsThrough(a, b, { x: j.x / u, y: j.y / u }, JUNK_RADIUS)) cut(j, swipe);
    junk = junk.filter((j) => !j.view.destroyed);
  };

  /** One piece of a volley of n: from alternate hands, aimed across the plate so the pieces spread. */
  const throwOne = (i: number, n: number) => {
    const kind = junkAt(thrown++);
    const view = drawJunk(new Graphics(), kind);
    view.scale.set(u);
    const from = { x: cr.x + (thrown % 2 ? -70 : 70) * u, y: cr.y - 10 * u };
    const to = { x: plateAt.x + (n > 1 ? lerp(-50, 50, i / (n - 1)) : 0) * u + (Math.random() * 16 - 8) * u, y: plateAt.y - 14 * u };
    const v = lob(from, to, lerp(FLIGHT_S[0], FLIGHT_S[1], Math.random()), GRAVITY * u);
    view.position.set(from.x, from.y);
    junkLayer.addChild(view);
    junk.push({ kind, view, x: from.x, y: from.y, vx: v.x, vy: v.y, spin: (Math.random() < 0.5 ? -1 : 1) * SPIN, landY: to.y, drop: false });
    cr.flinch = Math.max(cr.flinch, 0.4);
    play('whoosh');
  };

  /** A piece's lowest point on screen as it stands, in scene coordinates. */
  const lowest = (p: Piece) => {
    const c = Math.cos(p.view.rotation);
    const s = Math.sin(p.view.rotation);
    const kx = p.view.scale.x;
    const ky = p.view.scale.y;
    const pv = p.view.pivot;
    let y = -Infinity;
    for (const q of p.hull) y = Math.max(y, p.y + (q.x - pv.x) * kx * s + (q.y - pv.y) * ky * c);
    return y;
  };

  const report = () => {
    const d = host.dataset;
    const fmt = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`;
    d.state = cr.state;
    d.cuts = String(cr.cuts);
    d.cutsTotal = String(cutsTotal);
    d.heavies = String(heavies);
    d.finishes = String(finishes);
    d.thrown = String(thrown);
    d.landed = String(landed);
    d.halves = String(halves.length);
    d.finishHim = finishText.visible ? '1' : '0';
    d.craving = fmt(cravingMid());
    d.junk = junk
      .filter((j) => !j.drop)
      .map((j) => `${j.kind}:${fmt(toScreen(j))},${Math.round(j.vx)},${Math.round(j.vy)}`)
      .join(' ');
    d.slice = slice ? `${fmt(toScreen(slice.a))} ${fmt(toScreen(slice.b))}` : '';
    // Each piece's middle on screen, top piece first, and how many have come to rest on the counter.
    d.pieces = pieces.map((p) => fmt(p.view.toGlobal(p.mid))).join(' ');
    d.piecesDown = String(pieces.filter((p) => p.bounces > 0).length);
  };

  const frame = () => {
    const f = impact.update(performance.now());
    const dt = Math.min(MAX_DT, f.worldMs / 1000);
    const realDt = Math.min(0.1, f.realMs / 1000);
    realClock += realDt;
    if (f.ink !== inked) {
      scene.filters = f.ink ? [f.ink] : [];
      inked = f.ink;
    }

    // The Craving bobs and sways; a cut makes it flinch.
    cr.t += dt;
    cr.flinch = Math.max(0, cr.flinch - dt * 4);
    let sx = 1;
    let sy = 1;
    if (cr.state === 'alive' || cr.state === 'rising') {
      cr.x = W / 2 + Math.sin(cr.t * 0.8) * W * 0.18;
      cr.y = hoverY + Math.sin(cr.t * 2.1) * 8 * u;
      imp.rotation = 0;
    }
    if (cr.state === 'alive') {
      nextThrow -= dt;
      if (nextThrow <= 0) {
        const n = volleySize(cr.cuts);
        for (let i = 0; i < n; i++) throwOne(i, n);
        nextThrow = throwGap(cr.cuts);
      }
      sx = 1 + cr.flinch * 0.12;
      sy = 1 - cr.flinch * 0.1;
    } else if (cr.state === 'staggering' || cr.state === 'finish-him') {
      // Reeling dizzy: it drifts to the middle and down, sways and tips, knocked back at first.
      cr.sway += dt;
      cr.reel = Math.max(0, cr.reel - dt * 2.5);
      const k = clamp(dt * 3);
      cr.x = lerp(cr.x, W / 2 + Math.sin(cr.sway * 2.3) * 16 * u, k);
      cr.y = lerp(cr.y, reelY + Math.sin(cr.sway * 4.6) * 5 * u, k);
      imp.rotation = Math.sin(cr.sway * 1.9) * 0.14 - cr.reel * 0.25;
      sx = 1 + cr.reel * 0.2;
      sy = 1 - cr.reel * 0.15;
      if (cr.state === 'staggering') {
        cr.timer -= dt;
        if (cr.timer <= 0) finishHim();
      }
    } else if (cr.state === 'popped') {
      cr.timer -= dt;
      if (cr.timer <= 0) {
        cr.state = 'rising';
        cr.timer = PUFF_S;
        cr.cuts = 0;
        cr.t = 0;
        imp.visible = true;
        impBody.clear();
        drawCraving(impBody);
        play('puff');
      }
    } else if (cr.state === 'rising') {
      cr.timer -= dt;
      // Puffing back up: overshoots, then settles.
      const p = clamp(1 - cr.timer / PUFF_S);
      sx = sy = easeOutBack(p);
      if (cr.timer <= 0) {
        cr.state = 'alive';
        nextThrow = FIRST_THROW_S;
        pop('MORE!', cr.x, cr.y - 110 * u, 20, 0xffffff, 0x000000, false, 1);
      }
    }
    imp.position.set(cr.x, cr.y + (1 - sy) * 60 * u);
    imp.scale.set(u * sx, u * sy);

    // Dizzy stars circle over its horns.
    stars.clear();
    if (cr.state === 'staggering' || cr.state === 'finish-him') {
      for (let i = 0; i < 3; i++) {
        const a = cr.sway * 4 + (i / 3) * Math.PI * 2;
        const x = Math.cos(a) * 46;
        const y = -96 + Math.sin(a) * 10;
        const r = 7 + Math.sin(a) * 2;
        const pts: number[] = [];
        for (let k = 0; k < 10; k++) {
          const q = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = k % 2 ? r * 0.45 : r;
          pts.push(x + Math.cos(q) * rr, y + Math.sin(q) * rr);
        }
        stars.poly(pts).fill(0xffe066).stroke({ width: 1.5, color: 0x2a1606 });
      }
    }

    // The kitchen dims from the tenth cut until the pieces puff away.
    const dimTo = cr.state === 'staggering' || cr.state === 'finish-him' || cr.state === 'sliced' ? 0.6 : 0;
    dim.alpha = lerp(dim.alpha, dimTo, clamp(dt * 5));

    // FINISH HIM slams in from three times its size over its head, then throbs while it waits.
    if (finishText.visible) {
      const s = realClock - finishAt;
      const slam = s < 0.14 ? lerp(3, 1, easeOut(s / 0.14)) : 1 + 0.04 * Math.sin((s - 0.14) * 7);
      finishText.scale.set(slam);
      const head = imp.toGlobal({ x: 0, y: -100 });
      // Mostly centred, leaning a little toward the Craving as it sways, so the words keep clear of the edges.
      finishText.position.set(clamp(lerp(W / 2, head.x, 0.3), finishText.width / 2 + 6, W - finishText.width / 2 - 6), Math.max(o.hudTop + finishSize * 0.6, head.y - finishSize * 0.75));
    }

    // ---- The slice: still beat, slide off in slow motion, fall, land, puff ----
    glow.clear();
    if (slice) {
      if (!slice.released && !impact.frozen()) {
        // The freeze lets go: the top piece starts to slide off along the cut.
        slice.released = true;
        const mid = toScreen(pieces[0] ? { x: pieces[0].x, y: pieces[0].y } : { x: W / 2, y: H / 2 });
        pop('ズバァッ', mid.x, mid.y - 120 * u, 64, 0xffffff, FINISH_RED, true, 1.8, -0.12, 10);
        const ang = Math.atan2(slice.d.y, slice.d.x);
        for (const p of pieces) sparks(p.x, p.y, ang, 18, 1.8);
      }
      if (!slice.released) {
        // The still beat: only a thin white line glows along the cut.
        const pulse = 0.75 + 0.25 * Math.sin(realClock * 30);
        glow.moveTo(slice.ga.x, slice.ga.y).lineTo(slice.gb.x, slice.gb.y).stroke({ width: 10 * u, color: 0xffffff, alpha: 0.18 * pulse, cap: 'round' });
        glow.moveTo(slice.ga.x, slice.ga.y).lineTo(slice.gb.x, slice.gb.y).stroke({ width: 2.5 * u, color: 0xffffff, alpha: pulse, cap: 'round' });
      } else {
        slice.t += dt;
        const fade = clamp(1 - slice.t / SLIDE_S);
        if (fade > 0) glow.moveTo(slice.ga.x, slice.ga.y).lineTo(slice.gb.x, slice.gb.y).stroke({ width: 2 * u, color: 0xffffff, alpha: fade, cap: 'round' });
        for (const p of pieces) {
          p.face.alpha = clamp(slice.t / (SLIDE_S * 0.3));
          if (p.rest) continue;
          if (slice.t < SLIDE_S) {
            // Sliding: the top piece moves off along the cut, speeding up; the bottom one holds.
            if (p.side === 1) {
              const s = SLIDE_UNITS * u * (slice.t / SLIDE_S) ** 2;
              const prev = SLIDE_UNITS * u * Math.max(0, (slice.t - dt) / SLIDE_S) ** 2;
              p.x += slice.d.x * (s - prev);
              p.y += slice.d.y * (s - prev);
              p.view.rotation += slice.d.x * 0.25 * dt;
              // It leaves the slide slower than it slid, so it tumbles onto the counter rather than off the screen.
              const v = SLIDE_UNITS * u / SLIDE_S;
              p.vx = slice.d.x * v * 0.5;
              p.vy = slice.d.y * v;
              p.vr = slice.d.x >= 0 ? 1.5 : -1.5;
            } else {
              p.vx = -slice.d.x * 40 * u;
              p.vr = slice.d.x >= 0 ? -0.9 : 0.9;
            }
          } else {
            p.vy += PIECE_GRAVITY * u * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.view.rotation += p.vr * dt;
            // The screen's sides stop it.
            const wall = 70 * u;
            if ((p.x < wall && p.vx < 0) || (p.x > W - wall && p.vx > 0)) {
              p.vx = -p.vx * 0.3;
              p.vr *= -0.5;
            }
            const over = lowest(p) - counterTop;
            if (over > 0) {
              p.y -= over;
              if (p.bounces === 0) {
                // First contact: a thud, dust and a jolt; a small bounce.
                play('thud');
                impact.shake(16);
                dust(p.x, 10);
                if (!slice.landedOnce) {
                  slice.landedOnce = true;
                  pop('CRAVING CUT', W / 2, Math.min(H * 0.42, counterTop - 150 * u), 34, DIET_AMBER, 0x000000, false, 2.2, -0.06, 6);
                }
              }
              p.bounces++;
              if (p.bounces >= 3 || Math.abs(p.vy) < 120 * u) {
                p.rest = true;
                p.vx = p.vy = p.vr = 0;
              } else {
                p.vy = -p.vy * 0.28;
                p.vx *= 0.5;
                p.vr *= 0.35;
              }
            }
          }
          p.view.position.set(p.x, p.y);
        }
        if (pieces.every((p) => p.rest)) slice.restT += dt;
        if (slice.restT >= REST_S || slice.t >= PIECES_MAX_S) {
          // The pieces puff into paper confetti; the Craving puffs back up a little later.
          for (const p of pieces) {
            const at = p.view.toGlobal(p.mid);
            const s = toScene(at.x, at.y);
            confetti(s.x, s.y, 60);
          }
          play('pop');
          impact.shake(10);
          pop('パンッ', W / 2, counterTop - 70 * u, 44, 0xffffff, 0x000000, true, 1.1, 0.08);
          for (const p of pieces) p.view.destroy({ children: true });
          pieces = [];
          sliceTex?.destroy(true);
          sliceTex = null;
          slice = null;
          cr.state = 'popped';
          cr.timer = RESPAWN_S;
        }
      }
    }

    for (const j of junk) {
      j.vy += GRAVITY * u * dt * (j.drop ? 3 : 1);
      j.x += j.vx * dt * (j.drop ? 0.4 : 1);
      j.y += j.vy * dt;
      j.view.rotation += j.spin * dt;
      j.view.position.set(j.x, j.y);
      if (j.drop) {
        j.view.alpha = Math.max(0, j.view.alpha - dt * 1.4);
        if (j.view.alpha <= 0 || j.y > H + 80) j.view.destroy();
        continue;
      }
      // A piece that reaches the plate lands with a plop and fades in a white puff; nothing is lost for it.
      if (j.vy > 0 && j.y >= j.landY) {
        landed++;
        play('plop');
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI * (0.1 + 0.8 * (i / 5));
          bit(new Graphics().circle(0, 0, 6 * u).fill({ color: 0xffffff, alpha: 0.7 }), { x: j.x, y: j.y, vx: Math.cos(a) * 60 * u, vy: Math.sin(a) * 60 * u, vr: 0, g: 0, drag: 2, life: 0.4 });
        }
        j.view.destroy();
      }
    }
    junk = junk.filter((j) => !j.view.destroyed);

    for (const h of halves) {
      h.t += dt;
      h.vy += GRAVITY * u * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.view.position.set(h.x, h.y);
      h.view.rotation += h.vr * dt;
      // Paper-flat: the half turns over like a sheet as it falls.
      h.view.scale.set(u, u * (0.35 + 0.65 * Math.abs(Math.cos(h.t * 7))));
      h.view.alpha = clamp(1.6 - h.t);
      if (h.t > 1.6 || h.y > H + 80) h.view.destroy({ children: true });
    }
    halves = halves.filter((h) => !h.view.destroyed);

    for (const b of bits) {
      b.t += dt;
      b.vx *= Math.max(0, 1 - b.drag * dt);
      b.vy = b.vy * Math.max(0, 1 - b.drag * dt) + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.view.position.set(b.x, b.y);
      b.view.rotation += b.vr * dt;
      // Confetti flutters: it turns over as it drifts down.
      if (b.vr) b.view.scale.y = Math.cos(b.t * b.vr);
      b.view.alpha = Math.min(1, (1 - b.t / b.life) * 2);
      if (b.t >= b.life) b.view.destroy();
    }
    bits = bits.filter((b) => b.t < b.life);

    // Words run on real time, so they stay readable through a freeze and the slow motion.
    for (const p of pops) {
      p.t += realDt;
      p.view.scale.set(p.t < 0.12 ? lerp(1.9, 1, easeOutBack(p.t / 0.12)) : 1);
      p.view.y -= p.rise * u * realDt;
      p.view.alpha = p.t > p.life * 0.7 ? clamp(1 - (p.t - p.life * 0.7) / (p.life * 0.3)) : 1;
      if (p.t >= p.life) p.view.destroy();
    }
    pops = pops.filter((p) => p.t < p.life);

    // The finger's trail: a white blade that tapers to its tail.
    points = points.filter((q) => realClock - q.t <= TRAIL_S);
    trail.clear();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const w = (i / points.length) * 9 * u;
      trail.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: w, color: 0xffffff, cap: 'round', alpha: 0.9 });
    }

    meter.clear();
    if (cr.state === 'alive') {
      for (let i = 0; i < CUTS_TO_FINISH; i++) {
        const x = meterX + i * (slot + 4 * u);
        meter.roundRect(x, meterY, slot, 8 * u, 3 * u).fill(i < cr.cuts ? DIET_AMBER : { color: 0x000000, alpha: 0.5 });
      }
    }
    hint.visible = cutsTotal === 0;

    app.render();
    report();
    if (!stopped) raf = requestAnimationFrame(frame);
  };

  /** A touch, in the scene's coordinates, stamped with its time. */
  const touch = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    return { ...toScene(e.clientX - r.left, e.clientY - r.top), t: performance.now() };
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    // A tap is what lets iOS play sound; unlock inside it.
    sound.unlock();
    finger = null;
    swipeTo(touch(e));
  };
  const onMove = (e: PointerEvent) => {
    if (!finger) return;
    swipeTo(touch(e));
  };
  const onUp = () => {
    sound.unlock();
    finger = null;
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
      sound.stop();
      stage.removeChildren().forEach((c) => c.destroy({ children: true }));
      sliceTex?.destroy(true);
      stage.filters = [];
      stage.position.set(0, 0);
      app.render();
      app.canvas.remove();
    },
  };
}
