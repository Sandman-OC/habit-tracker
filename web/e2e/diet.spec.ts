// Intent (HAT-41 plan, Eat within diet piece): ticking Eat within diet plays
// Clean Plate: a white plate spins down onto the row, chopsticks snap shut
// over it in a white flash, the plate gleams with キラッ, then DONE TONIGHT; a
// tap skips it. The tick unlocks Craving Cutter against the Craving, a
// grinning burger-bun imp that hurls burgers, fries and doughnuts at your
// plate: swipe through each to cut it into two halves with white sparks; ten
// cuts and the Craving deflates and pops into paper confetti, then puffs back
// up. No score. The captain chose the clean style: sparks and paper, no blood.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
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

test('Craving Cutter plays by touch: a swipe cuts a piece in two, ten cuts deflate and pop the Craving into confetti, and it puffs back up', async ({ page }, info) => {
  // WebKit on Windows draws each frame in software: a second of play takes about 12 seconds here.
  test.setTimeout(300_000);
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

    // The Craving throws its first volley.
    for (let i = 0; i < 20 && (await stage.getAttribute('data-thrown')) === '0'; i++) await runClock(page, 150);
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('cutter-throws.png') });

    // One swipe through a piece: one cut, two halves, and white sparks.
    const kinds = new Set((await swipeThroughNext(page, stage, 1)).map((p) => p.kind));
    await expect(stage).toHaveAttribute('data-cuts', '1');
    await expect(stage).toHaveAttribute('data-halves', '2');
    await runClock(page, 80);
    await page.screenshot({ path: info.outputPath('cutter-cut.png') });

    // Keep cutting until ten.
    for (let i = 0; i < 40 && (await stage.getAttribute('data-state')) === 'alive'; i++) {
      for (const p of await swipeThroughNext(page, stage)) kinds.add(p.kind);
    }
    // What it threw, and was cut, was burgers, fries and doughnuts.
    expect([...kinds].sort()).toEqual(['burger', 'doughnut', 'fries']);
    await expect(stage).toHaveAttribute('data-state', 'deflating');
    await expect(stage).toHaveAttribute('data-cuts', '10');
    await runClock(page, 400);
    expect(Number(await stage.getAttribute('data-scale-y'))).toBeLessThan(0.7);
    await page.screenshot({ path: info.outputPath('cutter-deflating.png') });

    // It pops into confetti.
    await runClock(page, 350);
    await expect(stage).toHaveAttribute('data-state', 'popped');
    await expect(stage).toHaveAttribute('data-pops', '1');
    await runClock(page, 150);
    await page.screenshot({ path: info.outputPath('cutter-popped.png') });

    // About 2.4 seconds later it puffs back up with its cuts reset, and throws again.
    await runClock(page, 2300);
    await expect(stage).toHaveAttribute('data-state', 'rising');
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
