// Intent (HAT-41 plan, clean-activity piece): ticking Clean spaces plays
// Sparkle Sweep: a broom blurs across the row in two strokes, the dust bursts
// into white sparkles, キラーン, SPOTLESS, then the week line, QUOTA MET on
// the tick that meets the quota and OPTIONAL EXTRA past it. The tick unlocks
// Scrub Down against the Dust Tyrant: grime covers the screen, scrubbing back
// and forth by touch wipes it, each clean patch knocks junk off the Tyrant,
// and at about 90% clean a polish flash shines it away before it returns
// under fresh grime. The captain chose clean: white sparkles and paper scraps.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const MON_9PM = '2026-12-14T10:00:00.000Z';
const SPARKLE_SWEEP_RUN_MS = 2100;

/** A streak of 4 with tonight checked in and seen, and Clean spaces ticked on each of `nights`, rewards seen. */
async function cleanServer(nights: string[]) {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  for (const at of nights) {
    server.setNow(at);
    server.service.checkIn('tap', 'clean');
  }
  server.setNow(THU_10PM);
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
  return server;
}

/**
 * One finger's stroke through the points, as touch pointer events on the
 * stage. Playwright's touchscreen only taps, so the drag is dispatched as the
 * pointer events an iPhone finger sends.
 */
async function touchStroke(stage: Locator, points: { x: number; y: number }[]) {
  await stage.evaluate((el, pts) => {
    const send = (type: string, p: { x: number; y: number }) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
    send('pointerdown', pts[0]!);
    for (const p of pts.slice(1)) send('pointermove', p);
    send('pointerup', pts[pts.length - 1]!);
  }, points);
}

/** Back-and-forth strokes across rows from y0 to y1, every `gap` pixels, in 20-pixel steps. */
function zigzag(W: number, y0: number, y1: number, gap: number) {
  const rows: { x: number; y: number }[][] = [];
  for (let y = y0; y <= y1; y += gap) {
    const there = Array.from({ length: Math.ceil(W / 20) + 1 }, (_, i) => ({ x: Math.min(W - 1, i * 20), y }));
    rows.push([...there, ...[...there].reverse()]);
  }
  return rows;
}

const data = (stage: Locator, key: string) => stage.evaluate((el, k) => (el as HTMLElement).dataset[k] ?? '', key);

test('the Clean spaces tick that meets the quota plays Sparkle Sweep: two broom strokes, white sparkles, キラーン, SPOTLESS and QUOTA MET; then Play opens Scrub Down', async ({ page }, info) => {
  const server = await cleanServer([]);
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('hint-clean')).toHaveText('0 / 1 this week');
    await expect(page.getByTestId('play-clean')).toHaveCount(0);
    await page.getByTestId('row-clean').scrollIntoViewIfNeeded();

    await page.getByTestId('switch-clean').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'sparkle-sweep');
    await expect(fx).toHaveAttribute('data-tone', 'quota');
    await expect(fx).toHaveAttribute('aria-label', 'Clean spaces: Sparkle Sweep, SPOTLESS, QUOTA MET · 1 / 1 THIS WEEK. Tap to skip.');

    await runClock(page, 100);
    await expect(fx).toHaveAttribute('data-beat', 'dust');
    await page.screenshot({ path: info.outputPath('sweep-dust.png') });
    await runClock(page, 200);
    await expect(fx).toHaveAttribute('data-beat', 'sweep-1');
    await page.screenshot({ path: info.outputPath('sweep-stroke-1.png') });
    await runClock(page, 360);
    await expect(fx).toHaveAttribute('data-beat', 'sweep-2');
    await page.screenshot({ path: info.outputPath('sweep-stroke-2.png') });
    await runClock(page, 260);
    await expect(fx).toHaveAttribute('data-beat', 'sparkle');
    await page.screenshot({ path: info.outputPath('sweep-sparkle.png') });
    await runClock(page, 300);
    await expect(fx).toHaveAttribute('data-beat', 'spotless');
    await page.screenshot({ path: info.outputPath('sweep-spotless.png') });

    await page.clock.fastForward(SPARKLE_SWEEP_RUN_MS);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-clean')).toBeChecked();
    await expect(page.getByTestId('hint-clean')).toHaveText('1 / 1 this week');
    await expect(page.getByTestId('play-clean')).toBeVisible();
    await page.screenshot({ path: info.outputPath('clean-row-after.png') });
  } finally {
    await server.close();
  }
});

test('a Clean spaces tick past the quota plays Sparkle Sweep over its OPTIONAL EXTRA line, and a tap skips it', async ({ page }, info) => {
  const server = await cleanServer([MON_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('switch-clean').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-tone', 'extra');
    await expect(fx).toHaveAttribute('aria-label', 'Clean spaces: Sparkle Sweep, SPOTLESS, OPTIONAL EXTRA · 2 / 1 THIS WEEK. Tap to skip.');
    await runClock(page, 1300);
    await page.screenshot({ path: info.outputPath('sweep-optional-extra.png') });
    await fx.tap();
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-clean')).toBeChecked();
  } finally {
    await server.close();
  }
});

test('Scrub Down: scrubbing back and forth by touch wipes the grime and knocks junk off the Dust Tyrant; at 90% a polish flash shines it away and it returns under fresh grime', async ({ page }, info) => {
  test.setTimeout(150_000);
  const server = await cleanServer([THU_10PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-clean').tap();
    const screen = page.getByTestId('activity');
    await expect(screen).toHaveAttribute('data-activity', 'scrub-down');
    const stage = page.getByTestId('scrub-stage');
    // It opens straight into play: no start button. The game's code loads on this first open, and
    // WebKit on Windows compiles it cold in software, which under load has taken past the default 5 seconds.
    await expect(stage).toHaveAttribute('data-state', 'grimy', { timeout: 20_000 });
    await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-clean', '0.00');
    await expect(stage).toHaveAttribute('data-junk', '12');
    await page.screenshot({ path: info.outputPath('scrub-grimy.png') });
    const { W, H } = await page.evaluate(() => ({ W: window.innerWidth, H: window.innerHeight }));

    // A tap with no movement wipes nothing.
    await page.touchscreen.tap(W / 2, H / 2);
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-clean', '0.00');

    // One pass along a row wipes some grime but leaves the patch dirty; back over it cleans the top-left patch.
    const top = H / 8;
    await touchStroke(stage, Array.from({ length: 8 }, (_, i) => ({ x: i * 20, y: top })));
    await runClock(page, 50);
    expect(Number(await data(stage, 'clean'))).toBeGreaterThan(0);
    await expect(stage).toHaveAttribute('data-junk', '12');
    for (const row of zigzag(W / 3 - 4, 10, H / 4 - 10, 40)) await touchStroke(stage, row);
    await runClock(page, 300);
    expect(Number(await data(stage, 'patches'))).toBeGreaterThanOrEqual(1);
    expect(Number(await data(stage, 'junk'))).toBeLessThan(12);
    await page.screenshot({ path: info.outputPath('scrub-first-patch.png') });

    // Back and forth over the rest of the screen, row by row, until the polish.
    const rows = zigzag(W, 10, H - 10, 50);
    for (const [i, row] of rows.entries()) {
      await touchStroke(stage, row);
      await runClock(page, 16);
      if (i === Math.floor(rows.length / 2)) await page.screenshot({ path: info.outputPath('scrub-half.png') });
      if ((await data(stage, 'state')) === 'polish') break;
    }
    await expect(stage).toHaveAttribute('data-state', 'polish');
    await expect(stage).toHaveAttribute('data-polishes', '1');
    await expect(stage).toHaveAttribute('data-junk', '0');
    await expect(stage).toHaveAttribute('data-flash', '1');
    expect(Number(await data(stage, 'clean'))).toBeGreaterThanOrEqual(0.9);
    await page.screenshot({ path: info.outputPath('scrub-polish-flash.png') });
    await runClock(page, 500);
    await page.screenshot({ path: info.outputPath('scrub-polish.png') });

    // It returns with fresh grime and all its junk, ready to scrub again.
    await runClock(page, 3200);
    await expect(stage).toHaveAttribute('data-state', 'grimy');
    await expect(stage).toHaveAttribute('data-clean', '0.00');
    await expect(stage).toHaveAttribute('data-junk', '12');
    await expect(stage).toHaveAttribute('data-polishes', '1');
    await page.screenshot({ path: info.outputPath('scrub-returned.png') });

    await page.getByTestId('activity-close').tap();
    await expect(screen).toHaveCount(0);
    await expect(page.getByTestId('switch-clean')).toBeChecked();
  } finally {
    await server.close();
  }
});
