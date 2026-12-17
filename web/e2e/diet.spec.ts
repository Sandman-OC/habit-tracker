// Intent (the nine-habits plan, Eat within diet piece): ticking Eat within diet plays
// Clean Plate: a white plate spins down onto the row, chopsticks snap shut
// over it in a white flash, the plate gleams with キラッ, then DONE TONIGHT; a
// tap skips it. The tick unlocks Craving Cutter against the Craving, a
// grinning burger-bun imp that hurls burgers, fries and doughnuts at your
// plate: swipe through each to cut it into two halves with white sparks. No
// score. The owner chose the clean style: sparks and paper, no blood.
// Intent (the second-round games plan, part 4): the owner asked for "freeze/more impact
// frames when cutting junk food. When you win, another interactive. have the
// text 'finish him' be above the enemy, you do one slice to the enemy, many
// impact frames, incredibly dramatic, enemy falls into two pieces where you cut
// him." Every cut freezes on impact frames; ten cuts bring FINISH HIM; one
// swipe through the Craving plays a Finisher's 8 frames and its two pieces
// fall either side of the swipe's line; then it puffs back up.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time.
const TEN_PM = '2026-12-17T11:00:00.000Z';

async function dietServer(tickedTonight: boolean) {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
  if (tickedTonight) server.service.markSeen(server.service.checkIn('tap', 'diet').checkin.id);
  return server;
}

test('ticking Eat within diet plays Clean Plate: the plate spins down, the chopsticks snap in a white flash, it gleams with キラッ and DONE TONIGHT, and a tap skips it', async ({ page }, info) => {
  test.slow();
  const server = await dietServer(false);
  try {
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-diet')).toHaveText('Daily · tick for Clean Plate');
    await expect(page.getByTestId('play-diet')).toHaveCount(0);

    await page.getByTestId('switch-diet').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'clean-plate');
    await expect(fx).toHaveAttribute('aria-label', 'Eat within diet: Clean Plate, DONE TONIGHT. Tap to skip.');
    // Each beat at a frame inside it, from the effect's own clock.
    for (const [at, beat] of [
      [260, 'spin'],
      [640, 'land'],
      [780, 'flash'],
      [1150, 'gleam'],
    ] as const) {
      await runClock(page, at - Number(await fx.getAttribute('data-t')));
      await expect(fx).toHaveAttribute('data-beat', beat);
      await page.screenshot({ path: info.outputPath(`clean-plate-${beat}.png`) });
    }
    // It ends on its own about 2 seconds after the tap.
    await runClock(page, 2000 - Number(await fx.getAttribute('data-t')) + 50);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-diet')).toBeChecked();
    await expect(page.getByTestId('hint-diet')).toHaveText('Craving Cutter unlocked');
    await expect(page.getByTestId('play-diet')).toBeVisible();

    // Take it back and tick again: it plays again, and a tap skips it.
    await page.getByTestId('switch-diet').tap();
    await expect(page.getByTestId('switch-diet')).not.toBeChecked();
    await page.getByTestId('switch-diet').tap();
    await expect(fx).toHaveAttribute('data-effect', 'clean-plate');
    await runClock(page, 400);
    await page.touchscreen.tap(200, 300);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-diet')).toBeChecked();
  } finally {
    await server.close();
  }
});

interface Piece {
  kind: string;
  x: number;
  y: number;
}

async function pieces(stage: Locator): Promise<Piece[]> {
  const raw = (await stage.getAttribute('data-junk')) ?? '';
  return raw
    .split(' ')
    .filter(Boolean)
    .map((s) => {
      const [kind, rest] = s.split(':');
      const [x, y] = rest!.split(',').map(Number);
      return { kind: kind!, x: x!, y: y! };
    });
}

/**
 * Steps frames until pieces are in the air clear of the title, then swipes
 * across each, up to max, in its own quick stroke with no frame between,
 * and returns the pieces it swiped.
 */
async function swipeThroughNext(page: Page, stage: Locator, max = Infinity): Promise<Piece[]> {
  for (let i = 0; i < 60; i++) {
    const inReach = (await pieces(stage)).filter((q) => q.y > 120 && q.y < 560).slice(0, max);
    if (inReach.length) {
      for (const p of inReach) {
        await page.mouse.move(p.x - 70, p.y - 20);
        await page.mouse.down();
        await page.mouse.move(p.x, p.y);
        await page.mouse.move(p.x + 70, p.y + 20);
        await page.mouse.up();
      }
      // The game writes its state at the end of a frame.
      await runClock(page, 16);
      return inReach;
    }
    await runClock(page, 150);
  }
  throw new Error('the Craving never threw anything to cut');
}

const framesOf = async (stage: Locator) => Number(await stage.getAttribute('data-impact-frames'));

/** Steps the page clock a frame at a time until the stage's attribute reads `value`. */
async function stepUntil(page: Page, stage: Locator, attr: string, value: string, max = 400) {
  for (let i = 0; i < max && (await stage.getAttribute(attr)) !== value; i++) await runClock(page, 16);
  await expect(stage).toHaveAttribute(attr, value);
}

const pointsOf = (raw: string | null) =>
  (raw ?? '')
    .split(' ')
    .filter(Boolean)
    .map((s) => {
      const [x, y] = s.split(',').map(Number);
      return { x: x!, y: y! };
    });

/** Which side of the line through a and b the point p is on, worked out here from the three points. */
const side = (a: { x: number; y: number }, b: { x: number; y: number }, p: { x: number; y: number }) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));

async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
}

test('Craving Cutter plays by touch: a cut freezes on impact frames, ten cuts bring FINISH HIM, one slice splits the Craving in two along the swipe, and it puffs back up', async ({ page }, info) => {
  // WebKit on Windows draws each frame in software: a second of play takes about 12 seconds here.
  test.setTimeout(600_000);
  const server = await dietServer(true);
  try {
    await openAt(page, server.url, TEN_PM);
    await page.getByTestId('play-diet').tap();
    await expect(page.getByTestId('activity')).toHaveAttribute('data-activity', 'craving-cutter');
    const stage = page.getByTestId('cutter-stage');
    // The game's module loads on first Play and compiles cold in WebKit, as openAt allows for the page itself.
    await expect(stage).toHaveAttribute('data-state', 'alive', { timeout: 20_000 });
    await expect(stage).toHaveAttribute('data-cuts', '0');
    // It opens straight into play: the first touch is on the stage itself, and it cuts nothing.
    await page.touchscreen.tap(200, 700);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-cuts', '0');
    await expect(stage).toHaveAttribute('data-impact-frames', '0');

    // The Craving throws its first volley.
    for (let i = 0; i < 20 && (await stage.getAttribute('data-thrown')) === '0'; i++) await runClock(page, 150);
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('cutter-throws.png') });

    // One swipe through a piece: a Light hit freezes the kitchen on the piece's silhouette and the cut line.
    const kinds = new Set((await swipeThroughNext(page, stage, 1)).map((p) => p.kind));
    await expect(stage).toHaveAttribute('data-cuts', '1');
    await expect(stage).toHaveAttribute('data-halves', '2');
    await expect(stage).toHaveAttribute('data-impact-hit', 'light');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', 'black');
    await page.screenshot({ path: info.outputPath('cutter-cut-impact.png') });
    await runClock(page, 60);
    await expect(stage).toHaveAttribute('data-impact', 'white');
    await page.screenshot({ path: info.outputPath('cutter-cut-impact-2.png') });
    // Then the freeze lets go and the halves part.
    await runClock(page, 60);
    await expect(stage).toHaveAttribute('data-hitstop', '0');
    await expect(stage).toHaveAttribute('data-impact-frames', '2');
    await runClock(page, 80);
    await page.screenshot({ path: info.outputPath('cutter-cut.png') });

    // Keep cutting until ten; FINISH HIM never shows before then.
    for (let i = 0; i < 40 && (await stage.getAttribute('data-state')) === 'alive'; i++) {
      await expect(stage).toHaveAttribute('data-finish-him', '0');
      for (const p of await swipeThroughNext(page, stage)) kinds.add(p.kind);
    }
    // What it threw, and was cut, was burgers, fries and doughnuts.
    expect([...kinds].sort()).toEqual(['burger', 'doughnut', 'fries']);
    await expect(stage).toHaveAttribute('data-state', 'staggering');
    await expect(stage).toHaveAttribute('data-cuts', '10');
    // It reels dizzy first, then FINISH HIM slams in over its head; what was in the air has dropped away.
    await stepUntil(page, stage, 'data-finish-him', '1');
    await expect(stage).toHaveAttribute('data-state', 'finish-him');
    await expect(stage).toHaveAttribute('data-junk', '');
    await runClock(page, 400);
    await page.screenshot({ path: info.outputPath('cutter-finish-him.png') });

    // It throws nothing while FINISH HIM waits.
    const thrownAtFinish = await stage.getAttribute('data-thrown');
    await runClock(page, 1500);
    await expect(stage).toHaveAttribute('data-thrown', thrownAtFinish!);

    // A swipe below its body misses: nothing happens, and FINISH HIM waits.
    const craving = pointsOf(await stage.getAttribute('data-craving'))[0]!;
    const framesBefore = await framesOf(stage);
    await swipe(page, { x: craving.x - 150, y: craving.y + 120 }, { x: craving.x + 150, y: craving.y + 120 });
    await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-state', 'finish-him');
    await expect(stage).toHaveAttribute('data-finish-him', '1');
    expect(await framesOf(stage)).toBe(framesBefore);

    // One swipe through its body, down to the right: a Finisher.
    const now = pointsOf(await stage.getAttribute('data-craving'))[0]!;
    await swipe(page, { x: now.x - 150, y: now.y - 110 }, { x: now.x + 150, y: now.y + 90 });
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'sliced');
    await expect(stage).toHaveAttribute('data-impact-hit', 'finisher');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-finish-him', '0');
    await page.screenshot({ path: info.outputPath('cutter-slice-impact.png') });
    await stepUntil(page, stage, 'data-impact', 'ink');
    await page.screenshot({ path: info.outputPath('cutter-slice-ink.png') });
    await stepUntil(page, stage, 'data-impact', 'tint');
    await page.screenshot({ path: info.outputPath('cutter-slice-tint.png') });
    // Its eight frames played; a still beat follows, frozen, with the cut line glowing.
    await stepUntil(page, stage, 'data-impact', '');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    expect(await framesOf(stage)).toBe(framesBefore + 8);
    await runClock(page, 300);
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await page.screenshot({ path: info.outputPath('cutter-still-beat.png') });

    // In slow motion the top piece slides off along the line; the two pieces lie either side of it.
    await stepUntil(page, stage, 'data-slowmo', '1');
    const [la, lb] = pointsOf(await stage.getAttribute('data-slice'));
    const startPieces = pointsOf(await stage.getAttribute('data-pieces'));
    expect(startPieces).toHaveLength(2);
    expect(side(la!, lb!, startPieces[0]!)).not.toBe(0);
    expect(side(la!, lb!, startPieces[1]!)).toBe(-side(la!, lb!, startPieces[0]!));
    await runClock(page, 900);
    await page.screenshot({ path: info.outputPath('cutter-slide.png') });
    const sliding = pointsOf(await stage.getAttribute('data-pieces'));
    expect(side(la!, lb!, sliding[0]!)).toBe(side(la!, lb!, startPieces[0]!));
    expect(side(la!, lb!, sliding[1]!)).toBe(side(la!, lb!, startPieces[1]!));

    // Both fall to the counter.
    await stepUntil(page, stage, 'data-pieces-down', '2', 600);
    await runClock(page, 100);
    await page.screenshot({ path: info.outputPath('cutter-pieces-down.png') });
    const down = pointsOf(await stage.getAttribute('data-pieces'));
    expect(down[0]!.y).toBeGreaterThan(startPieces[0]!.y + 100);
    expect(down[1]!.y).toBeGreaterThan(startPieces[1]!.y + 100);

    // The pieces puff into confetti, and a little later the Craving puffs back up with its cuts reset and throws again.
    await stepUntil(page, stage, 'data-state', 'popped', 600);
    await expect(stage).toHaveAttribute('data-finishes', '1');
    await runClock(page, 150);
    await page.screenshot({ path: info.outputPath('cutter-popped.png') });
    await stepUntil(page, stage, 'data-state', 'rising', 600);
    await expect(stage).toHaveAttribute('data-cuts', '0');
    const thrown = Number(await stage.getAttribute('data-thrown'));
    await runClock(page, 600);
    await expect(stage).toHaveAttribute('data-state', 'alive');
    await runClock(page, 1000);
    expect(Number(await stage.getAttribute('data-thrown'))).toBeGreaterThan(thrown);
    await page.screenshot({ path: info.outputPath('cutter-again.png') });

    await page.getByTestId('activity-close').tap();
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
