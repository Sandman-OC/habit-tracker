// Intent (the checklist plan, gym piece): ticking gym plays Iron Drop: a barbell
// slams onto the row, the screen cracks, ドゴォン; the tick that meets the
// week's quota shows QUOTA MET and a tick past it shows BONUS ROUND with
// OPTIONAL EXTRA. Gym's Play opens Iron Slam against the Excuse: tap fast to
// lift the bar overhead, one plate per gym session this week, then swipe down
// to crush the Excuse with an impact frame and a squashed body. The owner
// chose clean: white sparks and paper scraps, no blood.
import { expect, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const MON_9PM = '2026-12-14T10:00:00.000Z';
const TUE_9PM = '2026-12-15T10:00:00.000Z';
const IRON_DROP_RUN_MS = 2200;

/** A streak of 4 with tonight open, and gym ticked on each of `nights` earlier this week, rewards seen. */
async function gymServer(nights: string[]) {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: false });
  for (const at of nights) {
    server.setNow(at);
    server.service.markSeen(server.service.checkIn('tap', 'gym').checkin.id);
  }
  server.setNow(THU_10PM);
  return server;
}

const rowTransform = (page: Page) => page.getByTestId('row-gym').evaluate((el) => (el as HTMLElement).style.transform);

test('the gym tick that meets the quota drops the barbell: impact frame, cracked screen, ドゴォン and QUOTA MET; then gym’s Play opens Iron Slam', async ({ page }, info) => {
  test.slow();
  const server = await gymServer([MON_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('hint-gym')).toHaveText('1 / 2 this week');
    await page.getByTestId('switch-gym').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'iron-drop');
    await expect(fx).toHaveAttribute('data-banner', 'QUOTA MET');
    await expect(fx).toHaveAttribute('aria-label', 'Iron Drop: QUOTA MET, 2 / 2 THIS WEEK. Tap to skip.');

    await runClock(page, 200);
    await page.screenshot({ path: info.outputPath('iron-drop-falling.png') });
    // The bar lands at 260 ms: the first impact frame is black, the row squashed flat.
    await runClock(page, 90);
    await page.screenshot({ path: info.outputPath('iron-drop-impact.png') });
    expect(await rowTransform(page)).toMatch(/^scale\(/);
    await runClock(page, 600);
    await page.screenshot({ path: info.outputPath('iron-drop-quota-met.png') });

    await page.clock.fastForward(IRON_DROP_RUN_MS);
    await expect(fx).toHaveCount(0);
    expect(await rowTransform(page)).toBe('');
    await expect(page.getByTestId('hint-gym')).toHaveText('2 / 2 this week');

    await page.getByTestId('play-gym').tap();
    await expect(page.getByTestId('iron-slam')).toHaveAttribute('data-step', 'ready');
    await expect(page.getByTestId('slam-plates')).toHaveText('2 PLATESONE PER GYM SESSION THIS WEEK');
  } finally {
    await server.close();
  }
});

test('a gym tick past the quota plays BONUS ROUND over its OPTIONAL EXTRA line, and a skip restores the row', async ({ page }, info) => {
  const server = await gymServer([MON_9PM, TUE_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('switch-gym').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-banner', 'BONUS ROUND');
    await expect(fx).toHaveAttribute('aria-label', 'Iron Drop: BONUS ROUND, OPTIONAL EXTRA · 3 / 2 THIS WEEK. Tap to skip.');
    await runClock(page, 900);
    await page.screenshot({ path: info.outputPath('iron-drop-bonus-round.png') });
    expect(await rowTransform(page)).toMatch(/^scale\(/);
    await fx.tap();
    await expect(fx).toHaveCount(0);
    expect(await rowTransform(page)).toBe('');
  } finally {
    await server.close();
  }
});

test('Iron Slam: three sessions load three plates; fast taps press the bar overhead, a swipe down crushes the Excuse flat with an impact frame, and it springs back up', async ({ page }, info) => {
  test.setTimeout(150_000);
  const server = await gymServer([MON_9PM, TUE_9PM, THU_10PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-gym').tap();
    await expect(page.getByTestId('slam-plates')).toContainText('3 PLATES');
    expect(await page.getByTestId('slam-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('slam-ready.png') });
    await page.getByTestId('slam-start').tap();
    const stage = page.getByTestId('slam-stage');
    await expect(stage).toHaveAttribute('data-state', 'lift');
    await expect(stage).toHaveAttribute('data-plates', '3');

    // Two taps lift the bar a little; left alone for a second it sinks back.
    for (let i = 0; i < 2; i++) {
      await page.mouse.click(200, 450);
      await runClock(page, 50);
    }
    const lifted = Number(await stage.getAttribute('data-lift'));
    expect(lifted).toBeGreaterThan(0);
    await runClock(page, 1000);
    expect(Number(await stage.getAttribute('data-lift'))).toBeLessThan(lifted);

    // Fast taps, ten a second, get it overhead.
    for (let i = 0; i < 30 && (await stage.getAttribute('data-state')) === 'lift'; i++) {
      await page.mouse.click(200, 450);
      await runClock(page, 100);
    }
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('slam-overhead.png') });

    // A swipe down slams it.
    await page.mouse.move(200, 300);
    await page.mouse.down();
    await page.mouse.move(200, 330);
    await page.mouse.move(200, 380);
    await page.mouse.up();
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'drop');
    for (let i = 0; i < 40 && (await stage.getAttribute('data-state')) === 'drop'; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'crushed');
    await expect(stage).toHaveAttribute('data-crushes', '1');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', /white|black/);
    await page.screenshot({ path: info.outputPath('slam-impact-frame.png') });
    // Squashed to under half its height, and it stays flat under the bar.
    expect(Number(await stage.getAttribute('data-height'))).toBeLessThan(0.5);
    await runClock(page, 600);
    await expect(stage).toHaveAttribute('data-impact', '');
    expect(Number(await stage.getAttribute('data-impact-frames'))).toBe(3);
    expect(Number(await stage.getAttribute('data-height'))).toBeLessThan(0.5);
    await page.screenshot({ path: info.outputPath('slam-crushed.png') });

    // It peels itself up, springs back to its full height, and the bar is back in your hands.
    await runClock(page, 1500);
    await expect(stage).toHaveAttribute('data-state', 'lift');
    await expect(stage).toHaveAttribute('data-lift', '0.00');
    await runClock(page, 1500);
    expect(Number(await stage.getAttribute('data-distortion'))).toBeLessThan(0.05);
    await page.screenshot({ path: info.outputPath('slam-again.png') });

    await page.getByRole('button', { name: 'Leave Iron Slam' }).tap();
    await expect(page.getByTestId('iron-slam')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
