import { Container, Graphics, Text } from 'pixi.js';
import { bigText, clamp, easeIn, easeOut, easeOutBack, getPixi, HEAVY, lerp, verticalGradient } from '../kit.ts';
import type { Sound } from '../sound.ts';
import { bentoHeight, drawBento, drawBentoLid, drawBin, drawChef, drawHeart, drawIngredient, drawTick, INGREDIENT_COLOUR, INGREDIENT_NAME, type ChefPose } from './kitchen-art.ts';
import { addIngredient, dealMeal, INGREDIENTS, isDone, orderTime, RECIPES, streakAfter, type Ingredient, type Meal, type Order } from './rules.ts';

/**
 * Kitchen Rush, food prep's activity: an order ticket names a meal, and a tap
 * on each ingredient it needs hops that ingredient into the meal box before
 * the ticket's timer runs out. A finished box slams shut with hearts and the
 * chef cheers; a timeout wilts the ticket and the chef shrugs. Either way the
 * next ticket drops in. No score: the only thing kept is how many meals in a
 * row, which shortens the next ticket's time (rules.ts).
 *
 * Time comes from requestAnimationFrame's clock, as in the other games, so a
 * test that controls the page clock can step it frame by frame.
 */

export interface KitchenOptions {
  /** The element the canvas goes into; its data attributes report the game's state. */
  host: HTMLElement;
  sound: Sound;
}

export interface Kitchen {
  stop(): void;
}

type Phase = 'dealing' | 'order' | 'done' | 'timeout';

/** The ticket drops in over this long before its timer starts. */
const DEAL_MS = 420;
/** An ingredient's hop from its bin into the box. */
const HOP_MS = 420;
/** A wrong ingredient's hop to the rim, then back home. */
const BONK_OUT_MS = 300;
const BONK_BACK_MS = 480;
/** A bin's next character pops up this long after the last one hopped out. */
const REFILL_MS = 320;
/** From the box's lid slamming until the next ticket drops in. */
const DONE_MS = 1250;
/** From a timeout until the next ticket drops in. */
const TIMEOUT_MS = 1700;

interface Hop {
  ing: Ingredient;
  kind: 'in' | 'bonk';
  from: { x: number; y: number };
  to: { x: number; y: number };
  start: number;
  g: Graphics;
  /** Set on landing; an 'in' hop is then drawn inside the box. */
  landed: boolean;
}

interface Bit {
  kind: 'heart' | 'sparkle' | 'puff';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colour: number;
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

export async function startKitchen(o: KitchenOptions): Promise<Kitchen> {
  const app = await getPixi();
  const { host, sound } = o;
  const W = window.innerWidth;
  const H = window.innerHeight;

  host.appendChild(app.canvas);
  app.resize();
  const stage = app.stage;
  stage.removeChildren().forEach((c) => c.destroy({ children: true }));
  stage.filters = [];
  stage.alpha = 1;
  stage.position.set(0, 0);

  // ---- Layout: the ticket up top, the chef and box on the counter, the bins along the bottom ----
  const ticketW = Math.min(W - 32, 340);
  const ticketH = Math.min(H * 0.19, 128);
  const ticketTop = 12;
  const counterTop = H * 0.52;
  const chefR = Math.min(W * 0.09, H * 0.055, 40);
  const chef = { x: W * 0.25, y: counterTop - chefR * 2.6 };
  const boxW = Math.min(W * 0.44, 180);
  const boxH = bentoHeight(boxW);
  const box = { x: W * 0.66, y: counterTop + 16 };
  const lane = W / INGREDIENTS.length;
  const binW = lane * 0.86;
  const binS = Math.min(lane * 0.34, 30);
  const rimY = H * 0.82;
  const binAt = (i: number) => ({ x: lane * (i + 0.5), y: rimY + binW * 0.04 });
  /** Where an ingredient sits in the box: slot `i` of `n`, its feet's point. */
  const slotAt = (i: number, n: number) => ({ x: box.x + (n === 1 ? 0 : -boxW * 0.3 + (i * boxW * 0.6) / (n - 1)), y: box.y - boxH * 0.72 });
  const boxS = boxW * 0.13;

  const scene = new Container();
  const back = new Container();
  const chefG = new Graphics();
  const counter = new Graphics();
  const boxLayer = new Container();
  const inBox = new Container();
  const boxG = new Graphics();
  const lidG = new Graphics();
  boxLayer.addChild(inBox, boxG, lidG);
  const binChars = new Container();
  const binFronts = new Container();
  const hopLayer = new Container();
  const bitsG = new Graphics();
  const ticket = new Container();
  const words = new Container();
  scene.addChild(back, chefG, counter, boxLayer, binChars, binFronts, hopLayer, bitsG, ticket);
  stage.addChild(scene, words);

  // A bright kitchen: a cream tiled wall over a wooden counter and mint cupboards.
  back.addChild(
    verticalGradient(W, counterTop, [
      [0, '#fff1d6'],
      [1, '#ffe2b8'],
    ]),
  );
  const wall = new Graphics();
  for (let y = 0; y < counterTop; y += 28) wall.moveTo(0, y).lineTo(W, y).stroke({ width: 1.5, color: 0xe8c99a, alpha: 0.55 });
  for (let y = 0, row = 0; y < counterTop; y += 28, row++) for (let x = (row % 2) * 14; x < W; x += 28) wall.moveTo(x, y).lineTo(x, y + 28).stroke({ width: 1.5, color: 0xe8c99a, alpha: 0.55 });
  back.addChild(wall);
  counter.rect(0, counterTop, W, 22).fill(0xe0a96d).stroke({ width: 3, color: 0x2b1a12 });
  counter.rect(0, counterTop + 22, W, H - counterTop - 22).fill(0x8fd4c8);
  const doorGap = 12;
  const doorW = (W - doorGap * 4) / 3;
  for (let i = 0; i < 3; i++) {
    const dx = doorGap + i * (doorW + doorGap);
    counter.roundRect(dx, counterTop + 38, doorW, H * 0.15, 10).stroke({ width: 2, color: 0x5fa89c, alpha: 0.7 });
    counter.roundRect(dx + doorW / 2 - 14, counterTop + 46, 28, 6, 3).fill(0x5fa89c);
  }

  for (let i = 0; i < INGREDIENTS.length; i++) {
    const b = binAt(i);
    const g = new Graphics();
    drawBin(g, binW, INGREDIENT_COLOUR[INGREDIENTS[i]!]);
    g.position.set(b.x, rimY);
    binFronts.addChild(g);
    const label = bigText(INGREDIENT_NAME[INGREDIENTS[i]!], Math.min(lane * 0.17, 13), 0xffffff, 0x2b1a12, 3);
    label.position.set(b.x, rimY + binW * 0.36 + 16);
    binFronts.addChild(label);
  }

  const hint = bigText('TAP WHAT THE TICKET NEEDS', Math.min(W * 0.045, 17), 0xffffff, 0x2b1a12, 4);
  hint.position.set(W / 2, H * 0.68);
  words.addChild(hint);

  // ---- The ticket ----
  const paper = new Graphics();
  const ticketTitle = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: Math.min(W * 0.06, 22), fontWeight: '900', fill: 0x2b1a12, letterSpacing: 1 } });
  ticketTitle.anchor.set(0.5, 0);
  ticketTitle.position.set(0, 14);
  const icons = new Container();
  const ticksG = new Graphics();
  const timerG = new Graphics();
  ticket.addChild(paper, ticketTitle, icons, ticksG, timerG);
  ticket.position.set(W / 2, ticketTop);
  const iconY = ticketH * 0.66;
  const iconS = Math.min(ticketH * 0.17, 20);
  const iconX = (i: number, n: number) => (n === 1 ? 0 : (i - (n - 1) / 2) * Math.min(ticketW * 0.26, 84));
  const drawPaper = () => {
    paper.clear();
    paper.roundRect(-ticketW / 2, 0, ticketW, ticketH, 8).fill(0xffffff).stroke({ width: 3, color: 0x2b1a12 });
    paper.rect(-ticketW / 2 + 10, 42, ticketW - 20, 2).fill({ color: 0xff7b54, alpha: 0.6 });
    // The clip it hangs from.
    paper.roundRect(-22, -10, 44, 18, 4).fill(0x9aa3ad).stroke({ width: 2.5, color: 0x2b1a12 });
  };
  drawPaper();

  // ---- Bits and words ----
  const bits: Bit[] = [];
  const floaters: Floater[] = [];
  const floatText = (text: string, size: number, fill: number, x: number, y: number, life: number, opts: { vy?: number; pop?: number; rot?: number } = {}) => {
    const t = bigText(text, size, fill, 0x2b1a12, size * 0.16);
    const view = new Container();
    view.addChild(t);
    const half = t.width / 2 + 6;
    view.position.set(clamp(x, half, W - half), y);
    view.rotation = opts.rot ?? 0;
    words.addChild(view);
    floaters.push({ view, age: 0, life, vy: opts.vy ?? -20, pop: opts.pop ?? 1.8 });
    return view;
  };
  const spawn = (kind: Bit['kind'], x: number, y: number, n: number, colours: readonly number[], speed: number, life: number, r: number) => {
    for (let i = 0; i < n; i++) {
      const a = kind === 'heart' ? -Math.PI / 2 + (Math.random() - 0.5) * 1.8 : Math.random() * Math.PI * 2;
      const v = speed * (0.5 + Math.random() * 0.7);
      bits.push({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: r * (0.7 + Math.random() * 0.6), colour: colours[i % colours.length]!, age: 0, life: life * (0.8 + Math.random() * 0.4) });
    }
  };

  // ---- Chef's speech bubble ----
  const bubble = new Container();
  const bubbleBg = new Graphics();
  const bubbleText = new Text({ text: '', style: { fontFamily: HEAVY, fontSize: Math.min(W * 0.045, 17), fontWeight: '900', fontStyle: 'italic', fill: 0x2b1a12 } });
  bubbleText.anchor.set(0.5);
  bubble.addChild(bubbleBg, bubbleText);
  bubble.visible = false;
  words.addChild(bubble);
  let bubbleUntil = 0;
  const say = (text: string, ms: number) => {
    bubbleText.text = text;
    const bw = bubbleText.width + 24;
    const bh = bubbleText.height + 14;
    bubbleBg
      .clear()
      .roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2)
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x2b1a12 })
      .poly([-bw * 0.15, bh / 2 - 2, bw * 0.05, bh / 2 - 2, -bw * 0.28, bh / 2 + 14])
      .fill(0xffffff)
      .stroke({ width: 3, color: 0x2b1a12 })
      .rect(-bw * 0.15, bh / 2 - 6, bw * 0.19, 5)
      .fill(0xffffff);
    bubble.position.set(clamp(chef.x + chefR * 1.6, bw / 2 + 6, W - bw / 2 - 6), chef.y - chefR * 2.7);
    bubble.visible = true;
    bubbleUntil = world + ms;
  };

  // ---- State ----
  let world = 0;
  let phase: Phase = 'dealing';
  let phaseAt = 0;
  let bag: Meal[] = [];
  let order: Order = { meal: 'chicken', added: [] };
  let timeMs = 0;
  let leftMs = 0;
  let streak = 0;
  let meals = 0;
  let timeouts = 0;
  let bonks = 0;
  let orders = 0;
  /** Ingredients that have landed in the box: the ticket ticks them. */
  let landed: Ingredient[] = [];
  let lidAt = -1e9;
  /** The lid's slam effects have played for this box. */
  let slammed = false;
  let slideAt = -1e9;
  let chefPose: ChefPose = 'idle';
  let chefPoseUntil = 0;
  let cheerAt = -1e9;
  let wiltAt = -1e9;
  let shake = 0;
  let lastTickSecond = -1;
  let stopped = false;
  const hops: Hop[] = [];
  /** When each bin's character left it, or null while it sits there. */
  const awayAt: (number | null)[] = INGREDIENTS.map(() => null);
  const backAt: number[] = INGREDIENTS.map(() => -1e9);
  const blinkAt: number[] = INGREDIENTS.map((_, i) => 600 + i * 530);
  const binG: Graphics[] = INGREDIENTS.map(() => {
    const g = new Graphics();
    binChars.addChild(g);
    return g;
  });
  const chefBlinkEvery = 2600;

  const deal = () => {
    const d = dealMeal(bag, orders > 0 ? order.meal : null);
    bag = d.bag;
    order = { meal: d.meal, added: [] };
    orders++;
    landed = [];
    timeMs = orderTime(order.meal, streak);
    leftMs = timeMs;
    lastTickSecond = -1;
    phase = 'dealing';
    phaseAt = world;
    wiltAt = -1e9;
    lidAt = -1e9;
    slideAt = -1e9;
    slammed = false;
    for (const c of inBox.removeChildren()) c.destroy();
    ticketTitle.text = RECIPES[order.meal].title;
    for (const c of icons.removeChildren()) c.destroy();
    const needs = RECIPES[order.meal].needs;
    needs.forEach((ing, i) => {
      const g = new Graphics();
      drawIngredient(g, ing, iconS, { blink: 0 });
      g.position.set(iconX(i, needs.length), iconY + iconS);
      icons.addChild(g);
    });
    sound.layer([{ cue: 'ping', at: 0 }]);
  };

  const report = () => {
    host.dataset.state = phase;
    host.dataset.meal = order.meal;
    host.dataset.needs = RECIPES[order.meal].needs.join(',');
    host.dataset.in = order.added.join(',');
    host.dataset.ticked = landed.join(',');
    host.dataset.timeMs = String(timeMs);
    host.dataset.leftMs = String(Math.max(0, Math.round(leftMs)));
    host.dataset.streak = String(streak);
    host.dataset.meals = String(meals);
    host.dataset.timeouts = String(timeouts);
    host.dataset.bonks = String(bonks);
    host.dataset.orders = String(orders);
    host.dataset.chef = chefPose;
    host.dataset.bins = INGREDIENTS.map((ing, i) => {
      const b = binAt(i);
      return `${ing}:${Math.round(b.x)},${Math.round(b.y - binS)}`;
    }).join(' ');
  };

  // ---- Taps ----
  const tapBin = (i: number) => {
    const ing = INGREDIENTS[i]!;
    if (phase !== 'order' || awayAt[i] !== null) return;
    const r = addIngredient(order, ing);
    const from = binAt(i);
    const g = new Graphics();
    hopLayer.addChild(g);
    awayAt[i] = world;
    sound.layer([{ cue: 'squeak', at: 0 }]);
    hint.visible = false;
    if (r.result === 'in') {
      order = r.order;
      const needs = RECIPES[order.meal].needs;
      hops.push({ ing, kind: 'in', from, to: slotAt(needs.indexOf(ing), needs.length), start: world, g, landed: false });
      if (isDone(order)) {
        phase = 'done';
        phaseAt = world;
      }
    } else {
      bonks++;
      // To the rim's nearer corner, then home.
      const side = from.x < box.x ? -1 : 1;
      hops.push({ ing, kind: 'bonk', from, to: { x: box.x + side * boxW * 0.38, y: box.y - boxH - 4 }, start: world, g, landed: false });
    }
  };

  const onDown = (e: PointerEvent) => {
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (y < rimY - binS * 3.2 || y > rimY + binW * 0.6) return;
    tapBin(clamp(Math.floor(x / lane), 0, INGREDIENTS.length - 1));
  };
  host.addEventListener('pointerdown', onDown);

  const land = (h: Hop) => {
    h.landed = true;
    landed.push(h.ing);
    const g = new Graphics();
    drawIngredient(g, h.ing, boxS, { blink: 0, joy: true });
    g.position.set(h.to.x, h.to.y);
    inBox.addChild(g);
    hopLayer.removeChild(h.g);
    h.g.destroy();
    spawn('sparkle', h.to.x, h.to.y - boxS, 6, [0xffffff, 0xffe066], 120, 450, 4);
    sound.layer([{ cue: 'plop', at: 0 }]);
    if (phase === 'done' && landed.length === RECIPES[order.meal].needs.length) {
      // The last one in: the lid slams, hearts, the chef cheers, DONE!
      lidAt = world;
      slideAt = world + 650;
      cheerAt = world;
      chefPose = 'cheer';
      chefPoseUntil = world + 1100;
      meals++;
      streak = streakAfter(streak, 'done');
      sound.layer([
        { cue: 'lid', at: 90 },
        { cue: 'cheer', at: 140 },
        { cue: 'sparkle', at: 200 },
        { cue: 'stamp', at: 260 },
      ]);
    }
  };

  const timeOut = () => {
    phase = 'timeout';
    phaseAt = world;
    timeouts++;
    streak = streakAfter(streak, 'timeout');
    wiltAt = world;
    chefPose = 'shrug';
    chefPoseUntil = world + TIMEOUT_MS - 200;
    say('too slow!', TIMEOUT_MS - 200);
    // The box empties: whatever was in puffs away.
    for (const c of inBox.children) spawn('puff', c.x, c.y - boxS, 5, [0xffffff, 0xf2e6d8], 70, 600, 9);
    for (const c of inBox.removeChildren()) c.destroy();
    // Ingredients still in the air give up and hop home.
    for (const h of hops) if (h.kind === 'in' && !h.landed) h.kind = 'bonk';
    sound.layer([
      { cue: 'wilt', at: 0 },
      { cue: 'poof', at: 120 },
    ]);
  };

  // ---- Frame ----
  let raf = 0;
  let lastNow = performance.now();
  deal();

  const frame = () => {
    const now = performance.now();
    const dt = Math.min(50, now - lastNow);
    lastNow = now;
    world += dt;
    const sec = world / 1000;

    // ---- Phases ----
    if (phase === 'dealing' && world - phaseAt >= DEAL_MS) {
      phase = 'order';
      phaseAt = world;
    }
    if (phase === 'order') {
      leftMs -= dt;
      const whole = Math.ceil(leftMs / 1000);
      if (leftMs > 0 && leftMs <= 2000 && whole !== lastTickSecond) {
        lastTickSecond = whole;
        sound.layer([{ cue: 'tick', at: 0 }]);
      }
      if (leftMs <= 0) {
        leftMs = 0;
        timeOut();
      }
    }
    if (phase === 'done' && lidAt > -1e8 && world - lidAt >= DONE_MS) deal();
    if (phase === 'timeout' && world - phaseAt >= TIMEOUT_MS) deal();
    if (chefPose !== 'idle' && world >= chefPoseUntil) chefPose = 'idle';
    if (bubble.visible && world >= bubbleUntil) bubble.visible = false;

    // ---- Hops ----
    for (let i = hops.length - 1; i >= 0; i--) {
      const h = hops[i]!;
      const t = world - h.start;
      const bin = INGREDIENTS.indexOf(h.ing);
      let x: number;
      let y: number;
      let sx = 1;
      let sy = 1;
      let rot = 0;
      let s = binS;
      let dizzy = false;
      if (h.kind === 'in') {
        const k = clamp(t / HOP_MS);
        if (k >= 1 && !h.landed) {
          land(h);
          hops.splice(i, 1);
          continue;
        }
        const q = easeOut(k);
        x = lerp(h.from.x, h.to.x, q);
        y = lerp(h.from.y, h.to.y, k) - Math.sin(k * Math.PI) * (h.from.y - h.to.y + 70);
        s = lerp(binS, boxS, k);
        // Crouch, stretch through the air, squash on the way down.
        if (k < 0.15) [sx, sy] = [1 + 0.35 * (k / 0.15), 1 - 0.3 * (k / 0.15)];
        else if (k < 0.75) [sx, sy] = [0.82, 1.25];
        else [sx, sy] = [lerp(0.82, 1.2, (k - 0.75) / 0.25), lerp(1.25, 0.8, (k - 0.75) / 0.25)];
        rot = Math.sin(k * Math.PI) * 0.4 * (h.to.x > h.from.x ? 1 : -1);
      } else {
        if (t < BONK_OUT_MS) {
          const k = t / BONK_OUT_MS;
          x = lerp(h.from.x, h.to.x, easeOut(k));
          y = lerp(h.from.y, h.to.y, k) - Math.sin(k * Math.PI) * 60;
          [sx, sy] = [0.85, 1.2];
        } else {
          if (!h.landed) {
            // Bonk on the rim: a puff, a shake, a boing.
            h.landed = true;
            spawn('puff', h.to.x, h.to.y, 8, [0xffffff, 0xf2e6d8], 90, 500, 8);
            floatText('BONK!', Math.min(W * 0.06, 22), 0xffffff, h.to.x, h.to.y - 30, 0.7, { rot: (Math.random() - 0.5) * 0.4 });
            shake = Math.max(shake, 5);
            sound.layer([{ cue: 'boing', at: 0 }]);
          }
          const k = clamp((t - BONK_OUT_MS) / BONK_BACK_MS);
          if (k >= 1) {
            hopLayer.removeChild(h.g);
            h.g.destroy();
            hops.splice(i, 1);
            awayAt[bin] = null;
            backAt[bin] = world;
            continue;
          }
          x = lerp(h.to.x, h.from.x, k);
          y = lerp(h.to.y, h.from.y, easeIn(k)) - Math.sin(k * Math.PI) * 90;
          rot = (h.from.x < h.to.x ? -1 : 1) * k * Math.PI * 2;
          dizzy = true;
          if (k > 0.85) [sx, sy] = [1.25, 0.78];
        }
      }
      h.g.clear();
      drawIngredient(h.g, h.ing, s, { blink: 0, joy: h.kind === 'in', dizzy });
      h.g.position.set(x, y);
      h.g.scale.set(sx, sy);
      h.g.rotation = rot;
    }

    // ---- Bins: a character in each, blinking and bobbing; a fresh one pops up after one hops in ----
    INGREDIENTS.forEach((ing, i) => {
      const g = binG[i]!;
      g.clear();
      const away = awayAt[i] ?? null;
      // A fresh character pops up once the last one has landed in the box; a bonking one is the same character, so the bin waits for it.
      if (away !== null && world - away >= REFILL_MS && !hops.some((h) => h.ing === ing)) {
        awayAt[i] = null;
        backAt[i] = world;
      }
      if (awayAt[i] !== null) return;
      // Each character blinks for 120 ms every two to four and a half seconds, out of step with the others.
      if (world >= blinkAt[i]! + 120) blinkAt[i] = world + 1800 + Math.random() * 2600;
      const blink = world >= blinkAt[i]! ? 1 : 0;
      const b = binAt(i);
      const pop = clamp((world - backAt[i]!) / 260);
      const bob = Math.sin(sec * 3 + i * 1.3) * 3;
      drawIngredient(g, ing, binS, { blink });
      g.position.set(b.x, b.y + bob);
      const squish = 1 + Math.sin(sec * 3 + i * 1.3 + Math.PI / 2) * 0.04;
      g.scale.set(easeOutBack(pop) * (2 - squish), easeOutBack(pop) * squish);
      // The tofu wobbles like jelly.
      g.skew.x = ing === 'tofu' ? Math.sin(sec * 5) * 0.12 : 0;
    });

    // ---- Chef ----
    chefG.clear();
    const chefBlink = world % chefBlinkEvery < 110 ? 1 : 0;
    drawChef(chefG, chefR, chefPose, sec, chefBlink);
    const cheerT = world - cheerAt;
    const jump = chefPose === 'cheer' ? Math.abs(Math.sin((cheerT / 1100) * Math.PI * 2)) * chefR * 0.5 : 0;
    chefG.position.set(chef.x, chef.y - jump + Math.sin(sec * 2) * 1.5);
    // The cheer's spin: a full turn, seen as the chef's width flipping.
    chefG.scale.x = chefPose === 'cheer' && cheerT < 500 ? Math.cos((cheerT / 500) * Math.PI * 2) : 1;
    chefG.rotation = chefPose === 'shrug' ? -0.08 : 0;

    // ---- Box: lid open while filling; on DONE it slams, then the box slides off and a fresh one slides in ----
    const lidT = world - lidAt;
    const lid = phase === 'done' && lidAt > -1e8 ? easeIn(clamp(lidT / 110)) : 0;
    boxG.clear();
    drawBento(boxG, boxW);
    lidG.clear();
    drawBentoLid(lidG, boxW, lid);
    if (phase === 'done' && lidAt > -1e8 && lidT >= 110 && !slammed) {
      slammed = true;
      shake = Math.max(shake, 9);
      spawn('heart', box.x, box.y - boxH, 10, [0xff5f8a, 0xff8fa3, 0xff3d6e], 260, 1100, 9);
      spawn('sparkle', box.x, box.y - boxH * 0.5, 14, [0xffffff, 0xffe066, 0x8fd4ff], 260, 700, 5);
      floatText('DONE!', Math.min(W * 0.13, 52), 0xffe066, box.x, box.y - boxH * 0.55, 1.1, { vy: 0, pop: 2.4, rot: -0.12 });
    }
    let slide = 0;
    // The box waits for the last ingredient to land and the lid to slam before it slides off.
    if (phase === 'done' && slideAt > -1e8 && world >= slideAt) slide = easeIn(clamp((world - slideAt) / 380)) * W;
    else if (phase === 'dealing') slide = -(1 - easeOut(clamp((world - phaseAt) / 300))) * W;
    boxLayer.position.set(box.x + slide, box.y);
    host.dataset.boxShift = String(Math.round(slide));
    lidG.position.set(0, 0);
    boxG.position.set(0, 0);
    inBox.position.set(-box.x, -box.y);
    if (phase === 'dealing' && inBox.children.length) for (const c of inBox.removeChildren()) c.destroy();

    // ---- Ticket: drops in, ticks, a timer bar; wilts on a timeout ----
    const dropK = phase === 'dealing' ? clamp((world - phaseAt) / DEAL_MS) : 1;
    ticket.y = lerp(-ticketH - 30, ticketTop, easeOutBack(dropK));
    const wiltK = wiltAt > 0 ? easeOut(clamp((world - wiltAt) / 600)) : 0;
    ticket.rotation = wiltK * 0.1;
    ticket.y += wiltK * 14;
    ticket.scale.set(1 - 0.06 * wiltK, 1 - 0.14 * wiltK);
    ticket.tint = wiltK > 0 ? 0xb8ad9c : 0xffffff;
    ticksG.clear();
    const needs = RECIPES[order.meal].needs;
    needs.forEach((ing, i) => {
      if (!landed.includes(ing)) return;
      drawTick(ticksG, iconX(i, needs.length) + iconS * 0.9, iconY + iconS * 0.1, iconS * 0.55);
    });
    timerG.clear();
    const barW = ticketW - 28;
    const barY = ticketH - 16;
    const frac = timeMs > 0 ? clamp(leftMs / timeMs) : 0;
    const colour = frac > 0.5 ? 0x2fb84f : frac > 0.25 ? 0xffc233 : 0xff4d4d;
    timerG.roundRect(-barW / 2, barY, barW, 9, 4.5).fill(0xeee4d4).stroke({ width: 2, color: 0x2b1a12 });
    if (frac > 0) {
      const pulse = frac <= 0.25 && phase === 'order' ? 0.6 + 0.4 * Math.abs(Math.sin(sec * 10)) : 1;
      timerG.roundRect(-barW / 2 + 1, barY + 1, (barW - 2) * frac, 7, 3.5).fill({ color: colour, alpha: pulse });
    }

    // ---- Bits ----
    bitsG.clear();
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        bits.splice(i, 1);
        continue;
      }
      const s = dt / 1000;
      if (b.kind === 'heart') {
        b.vy += -60 * s;
        b.vx *= 1 - s * 2;
      } else if (b.kind === 'sparkle') {
        b.vx *= 1 - s * 4;
        b.vy *= 1 - s * 4;
      } else {
        b.vx *= 1 - s * 3;
        b.vy = b.vy * (1 - s * 3) - 20 * s;
      }
      b.x += b.vx * s + (b.kind === 'heart' ? Math.sin(b.age / 120) * 0.6 : 0);
      b.y += b.vy * s;
      const p = b.age / b.life;
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      if (b.kind === 'heart') drawHeart(bitsG, b.x, b.y, b.r, b.colour, alpha);
      else if (b.kind === 'sparkle') bitsG.star(b.x, b.y, 4, b.r, b.r * 0.35, p * 3).fill({ color: b.colour, alpha });
      else bitsG.circle(b.x, b.y, b.r * (1 + p)).fill({ color: b.colour, alpha: alpha * 0.8 });
    }

    // ---- Words ----
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]!;
      f.age += dt / 1000;
      const p = f.age / f.life;
      if (p >= 1) {
        f.view.destroy({ children: true });
        floaters.splice(i, 1);
        continue;
      }
      f.view.y += f.vy * (dt / 1000);
      f.view.scale.set(p < 0.15 ? lerp(f.pop, 1, easeOutBack(p / 0.15)) : 1);
      f.view.alpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
    }

    const shx = (Math.random() * 2 - 1) * shake;
    const shy = (Math.random() * 2 - 1) * shake * 0.7;
    shake = shake < 0.3 ? 0 : shake * Math.exp((-9 * dt) / 1000);
    scene.position.set(shx, shy);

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
