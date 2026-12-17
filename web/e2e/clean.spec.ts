// Intent (the nine-habits plan, clean-activity piece): ticking Clean spaces plays
// Sparkle Sweep: a broom blurs across the row in two strokes, the dust bursts
// into white sparkles, キラーン, SPOTLESS, then the week line, QUOTA MET on
// the tick that meets the quota and OPTIONAL EXTRA past it. The tick unlocks
// Scrub Down against the Dust Tyrant: grime covers the screen, scrubbing back
// and forth by touch wipes it, each clean patch knocks junk off the Tyrant,
// and enough of it clean ends the Tyrant before it returns under fresh grime.
// The owner chose clean: white sparkles and paper scraps.
//
// Intent (the second-round games plan, part 8, the owner's words): "The cleaning game,
// reduce the required whipping to 70%, at the end, I spray the monster with
// cleaning product, and they scream and howl loudly, they writhe, and squirm
// and burn (no flames) as if the cleaning product was acid ... Make the
// animation oddly long." The plan: at 70% a cleaner bottle slides in, a tap
// sprays three spritzes, the reaction runs about 15 s, taps do nothing
// during it, and then the Tyrant returns.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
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

test('Scrub Down: scrubbing back and forth by touch wipes the grime and knocks junk off the Dust Tyrant; at 70% the grime stops and a cleaner bottle slides in', async ({ page }, info) => {
  test.setTimeout(150_000);
  const server = await cleanServer([THU_10PM]);
  try {
    const { stage } = await openScrub(page, server.url);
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

    await scrubToBottle(page, stage, W, H, info.outputPath('scrub-half.png'));
    await expect(stage).toHaveAttribute('data-polishes', '1');
    await expect(stage).toHaveAttribute('data-junk', '0');
    await expect(stage).toHaveAttribute('data-bottle', '1');
    // It comes out at 70%: the stroke that crossed it can carry it a few percent further, never near the old 90%.
    const atBottle = Number(await data(stage, 'clean'));
    expect(atBottle).toBeGreaterThanOrEqual(0.7);
    expect(atBottle).toBeLessThan(0.8);

    // The grime stops: strokes over the whole screen while the bottle slides in wipe nothing more.
    for (const row of zigzag(W, 10, H - 10, 50)) await touchStroke(stage, row);
    await runClock(page, 700);
    expect(Number(await data(stage, 'clean'))).toBe(atBottle);
    await expect(stage).toHaveAttribute('data-state', 'bottle');
    await page.screenshot({ path: info.outputPath('scrub-bottle.png') });
  } finally {
    await server.close();
  }
});

test('Scrub Down: a tap on the bottle sprays three spritzes; the Tyrant howls, writhes, burns, gurgles and melts into a puddle for about 15 seconds, ignoring taps, then returns under fresh grime', async ({ page }, info) => {
  test.setTimeout(240_000);
  const server = await cleanServer([THU_10PM]);
  try {
    const { screen, stage } = await openScrub(page, server.url);
    const { W, H } = await page.evaluate(() => ({ W: window.innerWidth, H: window.innerHeight }));
    await scrubToBottle(page, stage, W, H);
    await runClock(page, 700);

    // The tap that sprays: three spritzes, the first two light hits and the third a heavy one.
    await page.touchscreen.tap(W * 0.8, H * 0.4);
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-state', 'acid');
    await expect(stage).toHaveAttribute('data-stage', 'spray');
    await expect(stage).toHaveAttribute('data-spritzes', '1');
    await expect(stage).toHaveAttribute('data-impact-hit', 'light');
    await page.screenshot({ path: info.outputPath('acid-spritz-1.png') });
    let ms = 50;
    const stepTo = async (until: number) => {
      while (ms < until) {
        await runClock(page, 50);
        ms += 50;
      }
    };
    await stepTo(1300);
    await expect(stage).toHaveAttribute('data-spritzes', '3');
    await expect(stage).toHaveAttribute('data-impact-hit', 'heavy');
    await expect(stage).toHaveAttribute('data-clean', '1.00');

    // Then the stages, each seen in order, each pictured a little after it starts.
    const seen: { stage: string; at: number }[] = [];
    const faces = new Set<string>();
    let tapped = false;
    let crownAtGurgle = '';
    let sagAtGurgle = 1;
    let scorchAtGurgle = 0;
    const pictured = new Set<string>();
    while (ms < 20_000) {
      await runClock(page, 100);
      ms += 100;
      const state = await data(stage, 'state');
      if (state !== 'acid') break;
      const now = await data(stage, 'stage');
      faces.add(await data(stage, 'face'));
      if (seen[seen.length - 1]?.stage !== now) {
        seen.push({ stage: now, at: ms });
        if (now === 'gurgle') {
          crownAtGurgle = await data(stage, 'crown');
          sagAtGurgle = Number(await data(stage, 'sag'));
          scorchAtGurgle = Number(await data(stage, 'scorch'));
        }
        if (now === 'sparkle') await expect(stage).toHaveAttribute('data-flash', '1');
      }
      const first = seen[seen.length - 1]!;
      if (!pictured.has(now) && ms - first.at >= 700) {
        pictured.add(now);
        await page.screenshot({ path: info.outputPath(`acid-${now}.png`) });
      }
      // A tap while it writhes does nothing: no fourth spritz, and the stages keep their time.
      if (now === 'writhe' && !tapped && ms - first.at >= 1000) {
        tapped = true;
        await page.touchscreen.tap(W / 2, H / 2);
        await runClock(page, 16);
        ms += 16;
        await expect(stage).toHaveAttribute('data-spritzes', '3');
        await expect(stage).toHaveAttribute('data-state', 'acid');
      }
    }
    expect(seen.map((s) => s.stage)).toEqual(['spray', 'howl', 'writhe', 'burn', 'gurgle', 'puddle', 'sparkle']);
    expect(tapped).toBe(true);
    // It howls and shrieks with its grin torn open, then gurgles; its crown is off, it has sagged and scorched before it melts.
    expect([...faces]).toEqual(expect.arrayContaining(['howl', 'shriek', 'gurgle']));
    expect(crownAtGurgle).toBe('off');
    expect(sagAtGurgle).toBeLessThan(0.75);
    expect(scorchAtGurgle).toBeGreaterThan(0.9);
    // About 15 seconds of page time from the tap until it is gone, freezes included.
    await expect(stage).toHaveAttribute('data-state', 'returning');
    expect(ms).toBeGreaterThan(14_500);
    expect(ms).toBeLessThan(17_000);

    // It returns with fresh grime and all its junk, ready to scrub again.
    await runClock(page, 1000);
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

test('Scrub Down: the close button leaves in the middle of the spray reaction', async ({ page }) => {
  test.setTimeout(150_000);
  const server = await cleanServer([THU_10PM]);
  try {
    const { screen, stage } = await openScrub(page, server.url);
    const { W, H } = await page.evaluate(() => ({ W: window.innerWidth, H: window.innerHeight }));
    await scrubToBottle(page, stage, W, H);
    await runClock(page, 700);
    await page.touchscreen.tap(W * 0.8, H * 0.4);
    for (let i = 0; i < 60; i++) await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-stage', 'writhe');
    await page.getByTestId('activity-close').tap();
    await expect(screen).toHaveCount(0);
    await expect(page.getByTestId('switch-clean')).toBeChecked();
  } finally {
    await server.close();
  }
});

/** Opens Scrub Down from the clean spaces row and waits for its grime. */
async function openScrub(page: Page, url: string) {
  await openAt(page, url, THU_10PM);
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
  return { screen, stage };
}

/** Back and forth over the whole screen, row by row, until the bottle comes out; pictures the half-way row into `halfShot`. */
async function scrubToBottle(page: Page, stage: Locator, W: number, H: number, halfShot?: string) {
  const rows = zigzag(W, 10, H - 10, 50);
  for (const [i, row] of rows.entries()) {
    await touchStroke(stage, row);
    await runClock(page, 16);
    if (halfShot && i === Math.floor(rows.length / 2)) await page.screenshot({ path: halfShot });
    if ((await data(stage, 'state')) === 'bottle') break;
  }
  await expect(stage).toHaveAttribute('data-state', 'bottle');
}
