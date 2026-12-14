import { ColorMatrixFilter, Container, Graphics, Text, type Filter } from 'pixi.js';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, inkMatrix, JAPANESE, lerp } from '../kit.ts';
import type { Sound } from '../sound.ts';
import { drawKnife, drawMealBox, drawSlice, drawVeg, GOLD, PREP_GREEN, SLICE, VEGS, type Veg } from './draw.ts';
import { drawGoblin, GOBLIN_TAUNTS } from './goblin.ts';
import { BEAT_MS, CHOPS_PER_BOX, CLEAN_MS, fillingGold, GOBLIN_HP, judgeTap, newRound, step, vegOnBeat, type PrepState } from './rules.ts';

/**
 * Prep Rhythm vs the Takeout Goblin: vegetables slide along the board to the
 * beat; a tap as one crosses the knife line chops it. A run of clean chops
 * fills a meal box, whose lid slams and which flies up and slams shut on the
 * goblin. The round's first boxes are gold, one per food prep this week, and
 * hit three times as hard. When the goblin's last hit point goes it is sealed
 * in the box, which bursts into confetti, and a new goblin comes back with the
 * gold boxes restored. No score and no timer.
 *
 * Time comes from requestAnimationFrame's clock, so a test that controls the
 * page clock can step it frame by frame and tap on a crossing.
 */

export interface RhythmOptions {
  host: HTMLElement;
  /** Gold boxes each round starts with: one per food prep this week. */
  gold: number;
  sound: Sound;
}

export interface Rhythm {
  stop(): void;
}

type Phase = 'play' | 'ko';

/** A vegetable takes three beats to slide from the right edge to the knife line. */
const TRAVEL_MS = BEAT_MS * 3;
/** The first vegetable crosses after this lead-in. */
const LEAD_MS = BEAT_MS * 4;
const LID_MS = 110;
const FLY_MS = 320;
/** From the K.O. until the next goblin lands. */
const KO_MS = 2600;
const DROP_MS = 380;
const PAPER_SCRAP = 0xf4f1e8;
const CONFETTI = [0xffffff, 0x9be15d, 0xffcc33, 0xff8a1f, 0xff5fa2, 0x6fd3ff];

interface Item {
  veg: Veg;
  cross: number;
  state: 'coming' | 'chopped' | 'missed';
  at: number;
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  t: number;
  life: number;
  colour: number;
  disc?: number;
}

interface Floater {
  view: Container;
  born: number;
  life: number;
  vy: number;
  pop: number;
}

interface Flying {
  gold: boolean;
  start: number;
  damage: number;
  ko: boolean;
  landed: boolean;
}

export async function startRhythm(o: RhythmOptions): Promise<Rhythm> {
  const app = await getPixi();
  const { host, sound, gold } = o;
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

  // ---- Layout: the goblin up top, the board across the middle, the box being filled below ----
  const goblinSize = Math.min(H * 0.25, W * 0.5, 210);
  const goblinBase = { x: W / 2, y: H * 0.1 + goblinSize };
  const boardTop = H * 0.5;
  const boardH = Math.min(H * 0.1, 80);
  const laneY = boardTop + boardH * 0.5;
  const KX = W * 0.3;
  const startX = W + 50;
  const vegSize = Math.min(W * 0.1, 40);
  const knifeLen = Math.min(W * 0.4, 170);
  const boxW = Math.min(W * 0.42, 170);
  const boxPos = { x: W * 0.62, y: H * 0.93 };

  const scene = new Container();
  const back = new Graphics();
  const goblinView = new Container();
  const goblinG = new Graphics();
  goblinView.addChild(goblinG);
  goblinView.position.set(goblinBase.x, goblinBase.y);
  const hpG = new Graphics();
  const lane = new Graphics();
  const vegLayer = new Container();
  const bitsG = new Graphics();
  const boxG = new Graphics();
  const flyLayer = new Container();
  const knife = new Graphics();
  drawKnife(knife, knifeLen);
  const impact = new Graphics();
  const words = new Container();
  const hud = new Container();
  scene.addChild(back, goblinView, hpG, lane, vegLayer, boxG, bitsG, flyLayer, knife, impact);
  stage.addChild(scene, words, hud);

  // A kitchen at night: tiled wall, a wooden counter and the cutting board.
  back.rect(0, 0, W, boardTop - 10).fill(0x151820);
  for (let y = 0; y < boardTop - 10; y += 34) back.moveTo(0, y).lineTo(W, y).stroke({ width: 1, color: 0xffffff, alpha: 0.04 });
  for (let x = 0; x < W; x += 34) back.moveTo(x, 0).lineTo(x, boardTop - 10).stroke({ width: 1, color: 0xffffff, alpha: 0.04 });
  back.circle(W / 2, goblinBase.y - goblinSize * 0.5, goblinSize).fill({ color: PREP_GREEN, alpha: 0.05 });
  back.rect(0, boardTop - 10, W, H - boardTop + 10).fill(0x2a1d14);
  back.roundRect(-20, boardTop, W + 40, boardH, 10).fill(0xc79a62).stroke({ width: 3, color: 0x000000 });
  for (let i = 0; i < 4; i++) back.moveTo(0, boardTop + boardH * (0.2 + i * 0.2)).lineTo(W, boardTop + boardH * (0.22 + i * 0.2)).stroke({ width: 1, color: 0x8a6236, alpha: 0.5 });

  // Speech bubble for the goblin's lines.
  const bubble = new Container();
  const bubbleBg = new Graphics();
  const bubbleText = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: Math.min(W * 0.04, 16), fill: 0x111111, fontWeight: '900' } });
  bubbleText.anchor.set(0.5);
  bubble.addChild(bubbleBg, bubbleText);
  scene.addChildAt(bubble, scene.getChildIndex(impact));
  let tauntIndex = 0;
  const say = (text: string) => {
    bubbleText.text = text;
    const bw = bubbleText.width + 24;
    const bh = bubbleText.height + 14;
    bubbleBg
      .clear()
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2)
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      .poly([-bw * 0.1, bh / 2 - 2, bw * 0.08, bh / 2 - 2, -bw * 0.18, bh / 2 + 14])
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x000000 })
      .rect(-bw * 0.1, bh / 2 - 6, bw * 0.18, 5)
      .fill(0xffffff);
    bubble.position.set(clamp(W / 2 + goblinSize * 0.45, bw / 2 + 6, W - bw / 2 - 6), goblinBase.y - goblinSize - bh / 2 - 6);
    bubble.visible = true;
  };
  say(GOBLIN_TAUNTS[0]);

  // ---- HUD ----
  const goldText = new Text({
    text: '',
    style: { fontFamily: HEAVY, fontSize: 11, fontStyle: 'italic', fill: 0xfff1b8, fontWeight: '900', letterSpacing: 0.5 },
  });
  goldText.anchor.set(0.5, 0);
  goldText.position.set(W / 2, Math.max(14, H * 0.03));
  const boxLabel = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: 12, fontStyle: 'italic', fill: 0xffffff, fontWeight: '900' } });
  boxLabel.anchor.set(0, 0.5);
  boxLabel.position.set(W * 0.06, boxPos.y - boxW * 0.25);
  const prompt = bigText('TAP AS EACH ONE\nHITS THE KNIFE', Math.min(W * 0.06, 24), 0xffffff, 0x000000, 5);
  prompt.position.set(W / 2, boardTop - Math.min(H * 0.08, 60));
  hud.addChild(goldText, boxLabel, prompt);

  // ---- State ----
  let s: PrepState = newRound(gold);
  let phase: Phase = 'play';
  let phaseAt = 0;
  /** Milliseconds of game time: the beat and the board run on it. */
  let world = 0;
  let nextBeat = 0;
  let nextClick = 0;
  /** Vegetables crossing before this time are not spawned: the goblin is away. */
  let spawnFrom = 0;
  let chopAt = -1e9;
  let squashAt = -1e9;
  let shake = 0;
  let impactFrames = 0;
  let impactInvert = false;
  let impactAt = { x: W / 2, y: goblinBase.y };
  let lidAt = -1e9;
  let chops = 0;
  let misses = 0;
  let slams = 0;
  let kos = 0;
  let stopped = false;
  const items: Item[] = [];
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const flying: Flying[] = [];
  const ink = new ColorMatrixFilter();

  const beatTime = (i: number) => LEAD_MS + i * BEAT_MS;
  const xOf = (it: Item) => KX + ((it.cross - world) / TRAVEL_MS) * (startX - KX);
  const uncut = () => items.filter((it) => it.state === 'coming');

  const report = () => {
    const next = uncut()[0];
    host.dataset.state = phase;
    host.dataset.fill = String(s.fill);
    host.dataset.goldLeft = String(s.goldLeft);
    host.dataset.boxGold = fillingGold(s) ? '1' : '0';
    host.dataset.hp = String(s.hp);
    host.dataset.chops = String(chops);
    host.dataset.misses = String(misses);
    host.dataset.slams = String(slams);
    host.dataset.kos = String(kos);
    host.dataset.nextCross = next ? String(Math.round(next.cross - world)) : '';
    host.dataset.goblinScale = goblinView.scale.y.toFixed(2);
  };

  const pop = (text: string, x: number, y: number, size: number, fill: number, stroke: number, life: number, family = HEAVY, popScale = 1.6, vy = -50) => {
    const t = bigText(text, size, fill, stroke, size * 0.14, family);
    const view = new Container();
    view.addChild(t);
    view.position.set(clamp(x, t.width / 2 + 6, W - t.width / 2 - 6), y);
    view.rotation = (Math.random() - 0.5) * 0.2;
    words.addChild(view);
    floaters.push({ view, born: world, life, vy, pop: popScale });
    return view;
  };

  const burstBits = (x: number, y: number, n: number, spread: number, colours: readonly number[], disc = false) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * spread;
      const v = 120 + Math.random() * 420;
      const spark = !disc && i % 4 === 0;
      bits.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 14,
        w: spark ? 3 : 6 + Math.random() * 8,
        h: spark ? 3 : 4 + Math.random() * 5,
        t: 0,
        life: spark ? 500 : 1600 + Math.random() * 600,
        colour: spark ? 0xffffff : colours[i % colours.length]!,
        disc: disc ? vegSize * 0.22 : undefined,
      });
    }
  };

  // ---- Chops, misses and the slam ----
  const breakRun = (why: string) => {
    const spilled = s.fill;
    s = step(s, 'miss').state;
    misses++;
    pop(why, KX, laneY - vegSize * 1.6, Math.min(W * 0.06, 22), 0xb9aecb, 0x000000, 0.7, HEAVY, 1.3);
    if (spilled > 0) burstBits(boxPos.x, boxPos.y - boxW * 0.4, spilled * 4, 1.6, [0xff8a1f, 0xf6ecf8, 0x7ad86a], true);
    say(GOBLIN_TAUNTS[++tauntIndex % GOBLIN_TAUNTS.length]!);
    sound.layer([{ cue: 'whiff', at: 0 }]);
  };

  const chop = (it: Item) => {
    it.state = 'chopped';
    it.at = world;
    chops++;
    const r = step(s, 'clean');
    s = r.state;
    shake = Math.max(shake, 3);
    burstBits(KX, laneY, 10, 2.2, [SLICE[it.veg], 0xffffff], true);
    pop('トン', KX + 30, laneY - vegSize * 1.5, Math.min(W * 0.07, 28), 0xffffff, 0x000000, 0.45, JAPANESE, 1.5);
    prompt.visible = false;
    bubble.visible = false;
    sound.layer([{ cue: 'chop', at: 0 }]);
    if (r.slam) {
      lidAt = world;
      flying.push({ gold: r.slam.gold, start: world + LID_MS, damage: r.slam.damage, ko: r.slam.ko, landed: false });
      sound.layer([{ cue: 'lid', at: 0 }]);
    }
  };

  const land = (f: Flying) => {
    f.landed = true;
    slams++;
    squashAt = world;
    impactFrames = f.gold ? 3 : 2;
    impactInvert = !impactInvert;
    shake = f.gold ? 22 : 14;
    impactAt = { x: goblinBase.x, y: goblinBase.y - goblinSize * 0.6 };
    // Clean hits: white sparks and paper scraps off the bag, never blood.
    burstBits(goblinBase.x, goblinBase.y - goblinSize * 0.5, f.gold ? 46 : 26, 3, [PAPER_SCRAP, 0xc89a64]);
    pop('バタン', goblinBase.x, goblinBase.y - goblinSize * 0.95, Math.min(W * 0.15, 60), f.gold ? GOLD : 0xffffff, 0x000000, 1.1, JAPANESE, 1.4, 0);
    // Under the hit points, clear of バタン above.
    pop(f.gold ? `GOLD BOX ×${f.damage}` : `×${f.damage}`, goblinBase.x, goblinBase.y + 50, Math.min(W * 0.07, 28), f.gold ? GOLD : PREP_GREEN, 0x000000, 1, HEAVY, 1.6, -30);
    sound.layer([
      { cue: 'boom', at: 0 },
      { cue: f.gold ? 'smash' : 'punch', at: 0 },
      ...(f.gold ? [{ cue: 'gold' as const, at: 60 }] : []),
    ]);
    if (f.ko) {
      phase = 'ko';
      phaseAt = world;
      kos++;
      bubble.visible = false;
      // Sealed in the box, the goblin bursts into confetti.
      burstBits(goblinBase.x, goblinBase.y - goblinSize * 0.5, 90, 3.2, CONFETTI);
      pop('ORDER CANCELLED', W / 2, H * 0.4, Math.min(W * 0.085, 34), PREP_GREEN, 0x000000, 2, HEAVY, 1.6, 0);
      sound.layer([{ cue: 'ko', at: 120 }]);
      // Vegetables already on the board finish; no new ones until the next goblin lands.
      spawnFrom = world + KO_MS + TRAVEL_MS * 0.5;
    }
  };

  // ---- Input: a tap anywhere chops ----
  let lastFrameAt = performance.now();
  const onDown = () => {
    const tapMs = world + (performance.now() - lastFrameAt);
    chopAt = world;
    const coming = uncut();
    const hit = judgeTap(
      tapMs,
      coming.map((it) => it.cross),
    );
    if (hit === null) {
      if (phase === 'play') breakRun('OFF BEAT');
    }
    else chop(coming[hit]!);
  };
  host.addEventListener('pointerdown', onDown);

  // ---- Frame ----
  let raf = 0;
  const diag = Math.hypot(W, H);

  const frame = () => {
    const now = performance.now();
    const dt = Math.min(50, now - lastFrameAt);
    lastFrameAt = now;
    world += dt;
    const filters: Filter[] = [];

    // Spawn each beat's vegetable as it enters from the right.
    while (beatTime(nextBeat) - TRAVEL_MS <= world) {
      const cross = beatTime(nextBeat);
      if (vegOnBeat(nextBeat) && cross >= spawnFrom) items.push({ veg: VEGS[nextBeat % VEGS.length]!, cross, state: 'coming', at: 0 });
      nextBeat++;
    }
    // A click on every beat keeps time, scheduled a frame or two ahead so it lands on the beat.
    while (beatTime(nextClick) <= world + 60) {
      sound.layer([{ cue: 'tick', at: Math.max(0, beatTime(nextClick) - world) }]);
      nextClick++;
    }
    // A vegetable past the knife line uncut is a miss, except while the
    // goblin is down: its MISS would land on ORDER CANCELLED and empty a
    // box the next goblin has not earned.
    for (const it of items) {
      if (it.state === 'coming' && world - it.cross > CLEAN_MS) {
        it.state = 'missed';
        it.at = world;
        if (phase === 'play') breakRun('MISS');
      }
    }
    for (let i = items.length - 1; i >= 0; i--) if (items[i]!.state !== 'coming' && world - items[i]!.at > 900) items.splice(i, 1);

    // The goblin comes back after a K.O.: a fresh round with the gold boxes restored.
    if (phase === 'ko' && world - phaseAt >= KO_MS) {
      phase = 'play';
      phaseAt = world;
      s = newRound(gold);
      say('I’m back. Extra fries.');
      pop('NEW ORDER', W / 2, H * 0.4, Math.min(W * 0.07, 28), 0xffffff, 0x000000, 1, HEAVY, 1.4, -20);
    }

    // ---- Goblin ----
    const beatPhase = ((world - LEAD_MS) / BEAT_MS) % 1;
    const chomp = phase === 'play' ? 0.5 + 0.5 * Math.cos(beatPhase * Math.PI * 2) : 0;
    goblinG.clear();
    drawGoblin(goblinG, goblinSize, chomp);
    const sq = world - squashAt;
    let sy = 1;
    let sx = 1;
    if (sq < 900) {
      // Flattened under the box for a beat, then springing back with a wobble.
      const flat = sq < 200 ? 1 : Math.exp(-(sq - 200) / 160) * Math.cos((sq - 200) / 45);
      const d = clamp(sq / 40) * flat;
      sy = 1 - 0.5 * d;
      sx = 1 + 0.28 * d;
    } else if (phase === 'play') {
      // Bobbing to the beat.
      sy = 1 + 0.03 * Math.cos(beatPhase * Math.PI * 2);
    }
    if (phase === 'ko') {
      goblinView.visible = false;
    } else {
      goblinView.visible = true;
      const back = world - phaseAt;
      const dropIn = kos > 0 && back < DROP_MS ? easeIn(back / DROP_MS) : 1;
      goblinView.y = lerp(-goblinSize * 0.2, goblinBase.y, dropIn);
    }
    goblinView.scale.set(sx, sy);

    // Hit points: a pip per point, under the goblin.
    hpG.clear();
    if (phase === 'play') {
      const pw = 16;
      const x0 = W / 2 - (GOBLIN_HP * (pw + 5)) / 2;
      for (let i = 0; i < GOBLIN_HP; i++)
        hpG.roundRect(x0 + i * (pw + 5), goblinBase.y + 12, pw, 7, 3).fill(i < s.hp ? 0xff5a5a : 0x3a3340).stroke({ width: 1.5, color: 0x000000 });
    }

    // ---- Board: the knife line, the beat pulse and the vegetables ----
    lane.clear();
    const pulse = 1 - clamp((((world - LEAD_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS / 200);
    for (let y = boardTop - 6; y < boardTop + boardH + 6; y += 10) lane.moveTo(KX, y).lineTo(KX, y + 5);
    lane.stroke({ width: 3, color: 0xffffff, alpha: 0.6 + 0.4 * pulse });
    lane.circle(KX, laneY, vegSize * (1 + 0.35 * pulse)).stroke({ width: 3, color: PREP_GREEN, alpha: 0.3 + 0.6 * pulse });

    for (const c of vegLayer.removeChildren()) c.destroy();
    for (const it of items) {
      const x = xOf(it);
      if (it.state === 'coming') {
        drawVegAt(vegLayer, it.veg, x, laneY, vegSize);
      } else if (it.state === 'missed') {
        // It slides off the board's end and drops.
        const k = (world - it.at) / 900;
        drawVegAt(vegLayer, it.veg, x, laneY + 600 * k * k, vegSize, (1 - k) ** 2);
      } else {
        // Chopped: two halves fall apart either side of the knife line.
        const k = (world - it.at) / 900;
        for (const side of [-1, 1]) drawVegAt(vegLayer, it.veg, KX + side * (8 + 60 * k), laneY + 300 * k * k, vegSize * 0.7, 1 - k, side * k * 3);
      }
    }

    // The knife: raised over the line, it drops on each tap.
    const since = world - chopAt;
    const down = since < 60 ? easeIn(since / 60) : since < 160 ? 1 - easeOut((since - 60) / 100) : 0;
    knife.position.set(KX - knifeLen * 0.08, lerp(boardTop - vegSize * 1.4, laneY - vegSize * 0.2, down));
    knife.rotation = lerp(0.25, 0, down);

    // ---- The box being filled, and any box in flight ----
    boxG.clear();
    const lidK = clamp((world - lidAt) / LID_MS);
    const lidOpen = world - lidAt < LID_MS + 60;
    boxG.position.set(boxPos.x, boxPos.y);
    if (lidOpen) drawMealBox(boxG, boxW, easeIn(lidK), flying[flying.length - 1]?.gold ?? false, 1);
    else if (phase === 'play') drawMealBox(boxG, boxW, 0, fillingGold(s), s.fill / CHOPS_PER_BOX);
    boxLabel.text = phase === 'play' ? `${fillingGold(s) ? 'GOLD BOX ×3' : 'MEAL BOX'}\n${s.fill} / ${CHOPS_PER_BOX} CHOPS` : '';
    goldText.text = `${gold} GOLD ${gold === 1 ? 'BOX' : 'BOXES'} · ONE PER FOOD PREP THIS WEEK`;

    for (const c of flyLayer.removeChildren()) c.destroy();
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]!;
      const k = (world - f.start) / FLY_MS;
      if (k < 0) continue;
      const target = { x: goblinBase.x, y: goblinBase.y - goblinSize * 0.62 };
      if (k < 1) {
        const q = easeIn(k);
        const g = new Graphics();
        drawMealBox(g, boxW, 1, f.gold);
        g.position.set(lerp(boxPos.x, target.x, q), lerp(boxPos.y, target.y, q) - Math.sin(k * Math.PI) * 60);
        g.rotation = (1 - q) * -0.6 + q * Math.PI;
        g.scale.set(lerp(1, 1.25, q));
        flyLayer.addChild(g);
      } else {
        if (!f.landed) land(f);
        // It sits on the goblin's head a moment, upside down, then fades.
        const after = world - f.start - FLY_MS;
        if (after > 500) {
          flying.splice(i, 1);
          continue;
        }
        const g = new Graphics();
        drawMealBox(g, boxW, 1, f.gold);
        g.position.set(target.x, goblinBase.y - goblinSize * sy * 0.98);
        g.rotation = Math.PI;
        g.scale.set(1.25);
        g.alpha = 1 - after / 500;
        flyLayer.addChild(g);
      }
    }

    // ---- Bits: slices, paper scraps, sparks, confetti ----
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.t += dt;
      if (b.t >= b.life) {
        bits.splice(i, 1);
        continue;
      }
      const sec = dt / 1000;
      b.vy += 900 * sec;
      b.vx *= 1 - Math.min(1, sec * 1.5);
      if (b.w > 3) b.vy = Math.min(b.vy, 260);
      b.x += b.vx * sec;
      b.y += b.vy * sec;
      b.rot += b.vr * sec;
    }
    bitsG.clear();
    for (const b of bits) {
      const alpha = Math.min(1, (1 - b.t / b.life) * 3);
      if (b.disc) drawSlice(bitsG, b.x, b.y, b.disc, b.rot, b.rot * 0.5, b.colour, alpha);
      else {
        const c = Math.cos(b.rot);
        const n = Math.sin(b.rot);
        const hw = b.w / 2;
        const hh = b.h / 2;
        bitsG.poly([b.x - hw * c + hh * n, b.y - hw * n - hh * c, b.x + hw * c + hh * n, b.y + hw * n - hh * c, b.x + hw * c - hh * n, b.y + hw * n + hh * c, b.x - hw * c - hh * n, b.y - hw * n + hh * c]).fill({ color: b.colour, alpha });
      }
    }

    // ---- Floating words ----
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      const p = (world - f.born) / (f.life * 1000);
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y += (f.vy * dt) / 1000;
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
    }

    // ---- Impact frame: black and white with rays from the slam ----
    impact.clear();
    if (impactFrames > 0) {
      const invert = impactFrames % 2 === 0 ? impactInvert : !impactInvert;
      ink.matrix = inkMatrix(invert);
      filters.push(ink);
      const { x: cx, y: cy } = impactAt;
      for (let j = 0; j < 24; j++) {
        const a = (j / 24) * Math.PI * 2 + impactFrames * 0.4;
        impact.poly([cx, cy, cx + Math.cos(a - 0.05) * diag, cy + Math.sin(a - 0.05) * diag, cx + Math.cos(a + 0.05) * diag, cy + Math.sin(a + 0.05) * diag]).fill(0xffffff);
      }
      host.dataset.impact = invert ? 'white' : 'black';
      impactFrames--;
    } else host.dataset.impact = '';

    const shx = (Math.random() * 2 - 1) * shake;
    const shy = (Math.random() * 2 - 1) * shake * 0.8;
    shake = Math.max(0, shake - dt * 0.09);
    stage.position.set(shx, shy);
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

function drawVegAt(layer: Container, veg: Veg, x: number, y: number, size: number, alpha = 1, rot = 0) {
  const v = new Graphics();
  drawVeg(v, veg, size);
  v.position.set(x, y);
  v.rotation = rot;
  v.alpha = Math.max(0, alpha);
  layer.addChild(v);
}
