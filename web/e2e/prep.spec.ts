// Intent (HAT-41 plan, food prep piece): ticking food prep plays Knife Rush:
// a chef's knife blurs across the row in five cuts, a carrot and an onion
// burst into paper-thin slices that drop into a meal box, トントン, PREPPED,
// then the week line (QUOTA MET on the tick that meets it, OPTIONAL EXTRA past
// it); a tap skips it. Food prep's Play opens Prep Rhythm vs the Takeout
// Goblin: tap as each vegetable crosses the knife line; a run of clean chops
// fills a meal box that slams shut on the goblin; each food prep this week
// starts you with a gold box that hits three times as hard. No score; it
// resets to play again. The captain chose clean: no blood.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const MON_9PM = '2026-12-14T10:00:00.000Z';
const TUE_9PM = '2026-12-15T10:00:00.000Z';
const KNIFE_RUSH_RUN_MS = 2200;

/** A streak of 4 with tonight open, and food prep ticked on each of `nights` this week, rewards seen. */
async function prepServer(nights: string[]) {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: false });
  for (const at of nights) {
    server.setNow(at);
    server.service.markSeen(server.service.checkIn('tap', 'food-prep').checkin.id);
  }
  server.setNow(THU_10PM);
  return server;
}

/** Runs the board until the next vegetable is on the knife line, then taps the screen with a finger. */
async function chopOnBeat(page: Page, stage: Locator) {
  for (let i = 0; i < 40 && !(await stage.getAttribute('data-next-cross')); i++) await runClock(page, 100);
  const next = Number(await stage.getAttribute('data-next-cross'));
  if (next > 0) await runClock(page, next);
  await page.touchscreen.tap(200, 300);
  await runClock(page, 16);
}

test('the food prep tick that meets the quota plays Knife Rush: five cuts, slices into the box, PREPPED and QUOTA MET; then food prep’s Play opens Prep Rhythm', async ({ page }, info) => {
  test.slow();
  const server = await prepServer([MON_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('hint-food-prep')).toHaveText('1 / 2 this week');
    await page.getByTestId('switch-food-prep').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'knife-rush');
    await expect(fx).toHaveAttribute('data-line', 'QUOTA MET · 2 / 2 THIS WEEK');
    await expect(fx).toHaveAttribute('aria-label', 'Knife Rush: PREPPED, QUOTA MET · 2 / 2 THIS WEEK. Tap to skip.');

    // Five cuts, one after another, each at its own slant.
    for (let cut = 1; cut <= 5; cut++) {
      for (let i = 0; i < 20 && (await fx.getAttribute('data-beat')) !== `cut-${cut}`; i++) await runClock(page, 16);
      await expect(fx).toHaveAttribute('data-beat', `cut-${cut}`);
      if (cut === 3) await page.screenshot({ path: info.outputPath('knife-rush-cut-3.png') });
    }
    for (let i = 0; i < 20 && (await fx.getAttribute('data-beat')) !== 'burst'; i++) await runClock(page, 16);
    await expect(fx).toHaveAttribute('data-beat', 'burst');
    await runClock(page, 260);
    await page.screenshot({ path: info.outputPath('knife-rush-slices.png') });
    for (let i = 0; i < 40 && (await fx.getAttribute('data-beat')) !== 'prepped'; i++) await runClock(page, 16);
    await expect(fx).toHaveAttribute('data-beat', 'prepped');
    await runClock(page, 450);
    await page.screenshot({ path: info.outputPath('knife-rush-prepped.png') });

    await page.clock.fastForward(KNIFE_RUSH_RUN_MS);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('hint-food-prep')).toHaveText('2 / 2 this week');

    await page.getByTestId('play-food-prep').tap();
    await expect(page.getByTestId('prep-rhythm')).toHaveAttribute('data-step', 'ready');
    await expect(page.getByTestId('rhythm-gold')).toHaveText('2 GOLD BOXES, ×3 EACHONE PER FOOD PREP THIS WEEK');
  } finally {
    await server.close();
  }
});

test('a food prep tick past the quota prints OPTIONAL EXTRA, and a tap skips Knife Rush', async ({ page }, info) => {
  const server = await prepServer([MON_9PM, TUE_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('switch-food-prep').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'knife-rush');
    await expect(fx).toHaveAttribute('data-line', 'OPTIONAL EXTRA · 3 / 2 THIS WEEK');
    await runClock(page, 1700);
    await page.screenshot({ path: info.outputPath('knife-rush-optional-extra.png') });
    await fx.tap();
    await expect(fx).toHaveCount(0);
  } finally {
    await server.close();
  }
});

test('Prep Rhythm by touch: four clean chops slam a gold box onto the Takeout Goblin for three, a miss empties the box, and the K.O. resets to play again', async ({ page }, info) => {
  test.setTimeout(240_000);
  // Tonight's tick is the week's only food prep: one gold box.
  const server = await prepServer([THU_10PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-food-prep').tap();
    await expect(page.getByTestId('rhythm-gold')).toContainText('1 GOLD BOX,');
    expect(await page.getByTestId('rhythm-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('rhythm-ready.png') });
    await page.getByTestId('rhythm-start').tap();
    const stage = page.getByTestId('rhythm-stage');
    await expect(stage).toHaveAttribute('data-state', 'play');
    await expect(stage).toHaveAttribute('data-hp', '6');
    await expect(stage).toHaveAttribute('data-box-gold', '1');

    // A tap with nothing at the knife is off the beat: a miss.
    await runClock(page, 400);
    await page.touchscreen.tap(200, 300);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-misses', '1');
    await expect(stage).toHaveAttribute('data-chops', '0');

    // Three clean chops fill three quarters of the gold box.
    for (let i = 0; i < 3; i++) await chopOnBeat(page, stage);
    await expect(stage).toHaveAttribute('data-chops', '3');
    await expect(stage).toHaveAttribute('data-fill', '3');
    await page.screenshot({ path: info.outputPath('rhythm-filling.png') });

    // Letting the next vegetable slide past the knife empties the box.
    for (let i = 0; i < 40 && !(await stage.getAttribute('data-next-cross')); i++) await runClock(page, 100);
    const next = Number(await stage.getAttribute('data-next-cross'));
    await runClock(page, next + 200);
    await expect(stage).toHaveAttribute('data-misses', '2');
    await expect(stage).toHaveAttribute('data-fill', '0');

    // Four clean chops in a row: the gold box slams shut on the goblin for three.
    for (let i = 0; i < 4; i++) await chopOnBeat(page, stage);
    for (let i = 0; i < 40 && (await stage.getAttribute('data-slams')) !== '1'; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-slams', '1');
    await expect(stage).toHaveAttribute('data-hp', '3');
    await expect(stage).toHaveAttribute('data-impact', /white|black/);
    await page.screenshot({ path: info.outputPath('rhythm-gold-slam-impact.png') });
    await runClock(page, 100);
    expect(Number(await stage.getAttribute('data-goblin-scale'))).toBeLessThan(0.8);
    await page.screenshot({ path: info.outputPath('rhythm-gold-slam.png') });
    await expect(stage).toHaveAttribute('data-box-gold', '0');

    // Plain boxes hit for one each: three more take the last three points.
    for (let box = 1; box <= 3; box++) {
      for (let i = 0; i < 4; i++) await chopOnBeat(page, stage);
      for (let i = 0; i < 40 && (await stage.getAttribute('data-slams')) !== String(1 + box); i++) await runClock(page, 16);
      await expect(stage).toHaveAttribute('data-hp', String(3 - box));
    }
    await expect(stage).toHaveAttribute('data-state', 'ko');
    await expect(stage).toHaveAttribute('data-kos', '1');
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('rhythm-order-cancelled.png') });
    // Vegetables still on the board slide past while the goblin is down; they
    // are not misses, so no MISS lands on ORDER CANCELLED.
    await runClock(page, 1500);
    await expect(stage).toHaveAttribute('data-misses', '2');

    // A new goblin drops in, with full hit points and the gold box back.
    await runClock(page, 1100);
    await expect(stage).toHaveAttribute('data-state', 'play');
    await expect(stage).toHaveAttribute('data-hp', '6');
    await expect(stage).toHaveAttribute('data-box-gold', '1');
    await runClock(page, 600);
    await page.screenshot({ path: info.outputPath('rhythm-new-order.png') });

    await page.getByRole('button', { name: 'Leave Prep Rhythm' }).tap();
    await expect(page.getByTestId('prep-rhythm')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
