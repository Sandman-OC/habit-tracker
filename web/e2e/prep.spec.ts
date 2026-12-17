// Intent (the nine-habits plan, food prep piece): ticking food prep plays Knife Rush:
// a chef's knife blurs across the row in five cuts, a carrot and an onion
// burst into paper-thin slices that drop into a meal box, トントン, PREPPED,
// then the week line (QUOTA MET on the tick that meets it, OPTIONAL EXTRA past
// it); a tap skips it. The owner chose clean: no blood.
//
// Intent (the second-round games plan, part 3, the owner's words): "Food prep game to be a
// cooking game (ingredients: rice, veggies, mince, chicken, tofu). Recipies:
// chicken meal: chicken, rice, veggies ... Timer to tap ingredients, cute fun
// animations and characters." Food prep's Play opens Kitchen Rush: a tap on
// each ingredient the ticket needs hops it into the meal box in any order; a
// wrong or repeated one bonks off the rim; a finished box slams shut and the
// chef cheers; a timeout wilts the ticket, the chef shrugs, nothing is counted
// and the next ticket's time goes back to the start.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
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

const INGREDIENTS = ['rice', 'veggies', 'mince', 'chicken', 'tofu'];

/** Taps the ingredient character sitting in `ing`'s bin with a finger, where the game reports it. */
async function tapIngredient(page: Page, stage: Locator, ing: string) {
  const bins = Object.fromEntries(
    ((await stage.getAttribute('data-bins')) ?? '').split(' ').map((b) => {
      const [name, at] = b.split(':');
      return [name!, at!.split(',').map(Number)];
    }),
  );
  const [x, y] = bins[ing]!;
  await page.touchscreen.tap(x!, y!);
  await runClock(page, 16);
}

/** Steps the clock until the stage reports `value` for `attr`. */
async function stepUntil(page: Page, stage: Locator, attr: string, value: string, step = 16) {
  for (let i = 0; i < 400 && (await stage.getAttribute(attr)) !== value; i++) await runClock(page, step);
  await expect(stage).toHaveAttribute(attr, value);
}

const num = async (stage: Locator, attr: string) => Number(await stage.getAttribute(attr));

test('the food prep tick that meets the quota plays Knife Rush: five cuts, slices into the box, PREPPED and QUOTA MET; then food prep’s Play opens Kitchen Rush', async ({ page }, info) => {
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

    await page.getByRole('button', { name: 'Play Kitchen Rush' }).tap();
    await expect(page.getByTestId('kitchen-rush')).toHaveAttribute('data-step', 'ready');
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

test('Kitchen Rush by touch: a wrong ingredient bonks off, a chicken meal goes in any order and slams shut, and a timeout resets the timer', async ({ page }, info) => {
  test.setTimeout(240_000);
  const server = await prepServer([THU_10PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-food-prep').tap();
    await expect(page.getByTestId('kitchen-rush')).toHaveAttribute('data-step', 'ready');
    expect(await page.getByTestId('kitchen-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('kitchen-ready.png') });
    await page.getByTestId('kitchen-start').tap();
    const stage = page.getByTestId('kitchen-stage');
    await stepUntil(page, stage, 'data-state', 'order');
    await expect(stage).toHaveAttribute('data-orders', '1');
    await page.screenshot({ path: info.outputPath('kitchen-first-ticket.png') });

    // An ingredient the first ticket does not need bonks off the rim and hops home; nothing goes in.
    const needs = (await stage.getAttribute('data-needs'))!.split(',');
    const wrong = INGREDIENTS.find((i) => !needs.includes(i))!;
    await tapIngredient(page, stage, wrong);
    await expect(stage).toHaveAttribute('data-bonks', '1');
    await expect(stage).toHaveAttribute('data-in', '');
    await runClock(page, 330);
    await page.screenshot({ path: info.outputPath('kitchen-bonk.png') });
    await runClock(page, 500);

    // Finish tickets until a chicken meal comes: the three meals come once in every three tickets.
    while ((await stage.getAttribute('data-meal')) !== 'chicken') {
      const done = await num(stage, 'data-meals');
      for (const ing of (await stage.getAttribute('data-needs'))!.split(',')) await tapIngredient(page, stage, ing);
      await stepUntil(page, stage, 'data-meals', String(done + 1));
      await stepUntil(page, stage, 'data-state', 'order');
    }
    const streak = await num(stage, 'data-streak');
    expect(await num(stage, 'data-orders')).toBeLessThanOrEqual(3);
    await expect(stage).toHaveAttribute('data-needs', 'chicken,rice,veggies');
    await expect(stage).toHaveAttribute('data-time-ms', String(7000 - 300 * streak));

    // Out of the recipe's order: veggies, then chicken; each hops in and its picture on the ticket ticks.
    await tapIngredient(page, stage, 'veggies');
    await runClock(page, 200);
    await tapIngredient(page, stage, 'chicken');
    await expect(stage).toHaveAttribute('data-in', 'veggies,chicken');
    await page.screenshot({ path: info.outputPath('kitchen-hop.png') });
    await runClock(page, 700);
    await expect(stage).toHaveAttribute('data-ticked', 'veggies,chicken');
    // A second chicken is one too many: it bonks off.
    await tapIngredient(page, stage, 'chicken');
    await expect(stage).toHaveAttribute('data-bonks', '2');
    await expect(stage).toHaveAttribute('data-in', 'veggies,chicken');
    await runClock(page, 400);
    // Rice finishes the chicken meal: the lid slams, the chef cheers, DONE!
    await tapIngredient(page, stage, 'rice');
    await expect(stage).toHaveAttribute('data-state', 'done');
    // The box stays put while the rice is in the air, so it lands in the box.
    for (let i = 0; i < 60 && (await stage.getAttribute('data-chef')) !== 'cheer'; i++) {
      await expect(stage).toHaveAttribute('data-box-shift', '0');
      await runClock(page, 16);
    }
    await expect(stage).toHaveAttribute('data-chef', 'cheer');
    await expect(stage).toHaveAttribute('data-ticked', 'veggies,chicken,rice');
    await expect(stage).toHaveAttribute('data-streak', String(streak + 1));
    await runClock(page, 250);
    await page.screenshot({ path: info.outputPath('kitchen-done.png') });

    // The next ticket is 0.3 s quicker. Let it run out: it wilts, the chef shrugs, nothing is counted.
    await stepUntil(page, stage, 'data-state', 'order');
    const meals = await num(stage, 'data-meals');
    const start = (await stage.getAttribute('data-meal')) === 'tofu' ? 4000 : 7000;
    const quicker = start - 300 * (streak + 1);
    await expect(stage).toHaveAttribute('data-time-ms', String(quicker));
    await runClock(page, quicker - 1200);
    await page.screenshot({ path: info.outputPath('kitchen-hurry.png') });
    await stepUntil(page, stage, 'data-state', 'timeout');
    await expect(stage).toHaveAttribute('data-timeouts', '1');
    await expect(stage).toHaveAttribute('data-streak', '0');
    await expect(stage).toHaveAttribute('data-meals', String(meals));
    await expect(stage).toHaveAttribute('data-chef', 'shrug');
    await runClock(page, 600);
    await page.screenshot({ path: info.outputPath('kitchen-too-slow.png') });

    // The ticket after a timeout has its full time back.
    await stepUntil(page, stage, 'data-state', 'order');
    const after = await stage.getAttribute('data-meal');
    await expect(stage).toHaveAttribute('data-time-ms', after === 'tofu' ? '4000' : '7000');

    await page.getByRole('button', { name: 'Leave Kitchen Rush' }).tap();
    await expect(page.getByTestId('kitchen-rush')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
