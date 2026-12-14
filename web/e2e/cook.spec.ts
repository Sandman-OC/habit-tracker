// Intent (HAT-41 plan, softdev piece, for the captain's "1 hour of softdev
// practice (aka. Cooking)"): ticking Softdev practice plays Let Him Cook, a
// wok slamming onto the row, code glyphs tossed up and flaring, ジュワッ,
// COOKING, then DONE TONIGHT; the tick unlocks Bug Fry, where a tap on a bug
// crawling out of the Spaghetti Code flicks it into the wok, each bug fried
// pulls a strand loose, and the twelfth snaps the tangle straight before it
// knots up again. The captain chose clean for every activity: sparks and
// paper scraps, no blood.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-17T11:00:00.000Z';

/** The crawling bugs' positions, as the game reports them. */
async function bugsAt(stage: Locator) {
  const raw = (await stage.getAttribute('data-bugs-at')) ?? '';
  return raw
    .split(' ')
    .filter(Boolean)
    .map((s) => {
      const [x, y] = s.split(',').map(Number);
      return { x: x!, y: y! };
    });
}

/** Steps the clock until a bug is out, then taps it with a finger and lets it fly into the wok. */
async function fryOneBug(page: Page, stage: Locator) {
  for (let i = 0; i < 100 && (await bugsAt(stage)).length === 0; i++) await runClock(page, 50);
  const [bug] = await bugsAt(stage);
  expect(bug, 'a bug crawled out').toBeTruthy();
  await page.touchscreen.tap(bug!.x, bug!.y);
  await runClock(page, 500);
}

test('ticking Softdev practice plays Let Him Cook: the wok slams onto the row, glyphs toss and flare, ジュワッ, COOKING, DONE TONIGHT', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-softdev')).toHaveText('Daily · tick for Let Him Cook');
    await expect(page.getByTestId('play-softdev')).toHaveCount(0);

    await page.getByTestId('switch-softdev').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'let-him-cook');
    await expect(fx).toHaveAttribute('aria-label', 'Softdev practice (1 hour): Let Him Cook, DONE TONIGHT. Tap to skip.');
    await runClock(page, 150);
    await expect(fx).toHaveAttribute('data-beat', 'drop');
    await page.screenshot({ path: info.outputPath('cook-drop.png') });
    await runClock(page, 170);
    await expect(fx).toHaveAttribute('data-beat', 'impact-black');
    await page.screenshot({ path: info.outputPath('cook-impact.png') });
    await runClock(page, 40);
    await expect(fx).toHaveAttribute('data-beat', 'impact-white');
    await runClock(page, 200);
    await expect(fx).toHaveAttribute('data-beat', 'toss');
    await page.screenshot({ path: info.outputPath('cook-toss.png') });
    await runClock(page, 250);
    await expect(fx).toHaveAttribute('data-beat', 'flare');
    await page.screenshot({ path: info.outputPath('cook-flare.png') });
    await runClock(page, 250);
    await expect(fx).toHaveAttribute('data-beat', 'cooking');
    await runClock(page, 300);
    await expect(fx).toHaveAttribute('data-beat', 'done');
    await page.screenshot({ path: info.outputPath('cook-done.png') });
    await page.clock.fastForward(800);
    await expect(fx).toHaveCount(0);

    await expect(page.getByTestId('switch-softdev')).toBeChecked();
    await expect(page.getByTestId('hint-softdev')).toHaveText('Bug Fry unlocked');
    await expect(page.getByTestId('play-softdev')).toBeVisible();
  } finally {
    await server.close();
  }
});

test('a tap skips Let Him Cook', async ({ page }) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await page.getByTestId('switch-softdev').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'let-him-cook');
    await runClock(page, 500);
    await fx.tap();
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('play-softdev')).toBeVisible();
  } finally {
    await server.close();
  }
});

test('Bug Fry: a tapped bug flies into the wok, each fried bug loosens a strand, twelve snap the tangle straight and it knots up again', async ({ page }, info) => {
  test.setTimeout(240_000);
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'softdev');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);

    await page.getByTestId('play-softdev').tap();
    await expect(page.getByTestId('bug-fry')).toHaveAttribute('data-step', 'ready');
    expect(await page.getByTestId('bug-fry-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('fry-ready.png') });
    await page.getByTestId('bug-fry-start').tap();
    const stage = page.getByTestId('bug-fry-stage');
    // The game loads its code after the tap; step the clock only once it has started.
    await expect(stage).toHaveAttribute('data-state', 'playing');
    await runClock(page, 2500);
    expect(Number(await stage.getAttribute('data-bugs'))).toBeGreaterThanOrEqual(2);
    await expect(stage).toHaveAttribute('data-straight', '0.00');
    await page.screenshot({ path: info.outputPath('fry-bugs.png') });

    // A tap on empty floor, far from every bug, flicks nothing.
    await page.touchscreen.tap(30, 30);
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-misses', '1');
    await expect(stage).toHaveAttribute('data-flying', '0');

    // A tap on a bug flicks it: it flies, then lands in the wok, which flares, and one strand comes loose.
    const [bug] = await bugsAt(stage);
    await page.touchscreen.tap(bug!.x, bug!.y);
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-flying', '1');
    await expect(stage).toHaveAttribute('data-misses', '1');
    await runClock(page, 150);
    await page.screenshot({ path: info.outputPath('fry-flick.png') });
    await runClock(page, 300);
    await expect(stage).toHaveAttribute('data-fried', '1');
    await expect(stage).toHaveAttribute('data-flying', '0');
    await expect(stage).toHaveAttribute('data-flare', '1');
    const loose = Number(await stage.getAttribute('data-straight'));
    expect(loose).toBeGreaterThan(0);
    expect(loose).toBeLessThan(0.1);

    for (let n = 2; n <= 11; n++) {
      await fryOneBug(page, stage);
      await expect(stage).toHaveAttribute('data-fried', String(n));
    }
    await expect(stage).toHaveAttribute('data-state', 'playing');
    await page.screenshot({ path: info.outputPath('fry-eleven.png') });

    // The twelfth snaps the tangle into straight lines with a flash.
    await fryOneBug(page, stage);
    await expect(stage).toHaveAttribute('data-state', 'snapped');
    await expect(stage).toHaveAttribute('data-untangled', '1');
    await expect(stage).toHaveAttribute('data-bugs', '0');
    await runClock(page, 400);
    expect(Number(await stage.getAttribute('data-straight'))).toBeGreaterThan(0.95);
    await page.screenshot({ path: info.outputPath('fry-snapped.png') });

    // Then it knots up again and the bugs come back: play as often as you like.
    await runClock(page, 3200);
    await expect(stage).toHaveAttribute('data-state', 'playing');
    await expect(stage).toHaveAttribute('data-fried', '0');
    expect(Number(await stage.getAttribute('data-straight'))).toBeLessThan(0.1);
    await runClock(page, 1000);
    expect(Number(await stage.getAttribute('data-bugs'))).toBeGreaterThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('fry-again.png') });

    await page.getByRole('button', { name: 'Leave Bug Fry' }).tap();
    await expect(page.getByTestId('bug-fry')).toHaveCount(0);
    await expect(page.getByTestId('switch-softdev')).toBeChecked();
  } finally {
    await server.close();
  }
});
