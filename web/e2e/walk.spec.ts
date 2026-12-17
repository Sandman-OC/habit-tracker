// Intent (the nine-habits plan, walk piece): ticking 30 minutes walking plays Stride
// Dash: speed lines rush past the row, a sneaker stamps down with a dust ring
// and a white shockwave, ダッ, 30 MIN, then DONE TONIGHT, and a tap skips it.
// The tick unlocks Couch Escape against the Couch Wraith: tap left and right
// thumbs in turn to run; slow down and its hands close in; hold top speed for
// about 5 seconds and you leap into a flying kick that bursts it into white
// stuffing; it comes back to play again, and the game closes at 4 AM. The
// owner chose clean for every activity: stuffing and white sparks, no blood.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time.
const TEN_PM = '2026-12-17T11:00:00.000Z';
// 4:05 AM Friday in Sydney: Thursday's night is over.
const AFTER_4AM = '2026-12-17T17:05:00.000Z';

const num = async (stage: Locator, name: string) => Number(await stage.getAttribute(`data-${name}`));

/** Steps the clock one animation frame at a time until the stage reports `value`. */
async function stepUntil(page: Page, stage: Locator, attr: string, value: string) {
  for (let i = 0; i < 200 && (await stage.getAttribute(attr)) !== value; i++) await runClock(page, 16);
  await expect(stage).toHaveAttribute(attr, value);
}

/**
 * Moves past 4 AM and runs the clock to the next 30-second refresh, returning once the page holds both of its
 * answers. They are network round trips, which a busy PC can stretch past an assertion's few seconds.
 */
async function refreshAfter4am(page: Page, server: { setNow(now: string): void }) {
  server.setNow(AFTER_4AM);
  const read = (path: string) =>
    page.waitForRequest((r) => new URL(r.url()).pathname === path).then(async (r) => (await r.response())?.finished());
  const answers = Promise.all([read('/api/today'), read('/api/history')]);
  await page.clock.fastForward(31_000);
  await answers;
}

/** Taps `n` times, every `everyMs`, on alternating thumbs (or one side), stepping the paused clock between taps. */
async function run(page: Page, n: number, everyMs: number, sides: 'alternate' | 'left' = 'alternate', until?: () => Promise<boolean>) {
  const { width, height } = page.viewportSize()!;
  for (let i = 0; i < n; i++) {
    const left = sides === 'left' || i % 2 === 0;
    await page.touchscreen.tap(left ? width * 0.2 : width * 0.8, height * 0.5);
    await runClock(page, everyMs);
    if (until && (await until())) return;
  }
}

test('ticking 30 minutes walking plays Stride Dash: speed lines, the sneaker stamps with a shockwave, ダッ, 30 MIN, DONE TONIGHT; a tap skips it', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-walk')).toHaveText('Daily · tick for Stride Dash');
    await expect(page.getByTestId('play-walk')).toHaveCount(0);

    await page.getByTestId('switch-walk').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'stride-dash');
    await expect(fx).toHaveAttribute('aria-label', '30 minutes walking: Stride Dash, 30 MIN, DONE TONIGHT. Tap to skip.');
    await runClock(page, 200);
    await expect(fx).toHaveAttribute('data-beat', 'dash');
    await page.screenshot({ path: info.outputPath('stride-dash.png') });
    await runClock(page, 180);
    await expect(fx).toHaveAttribute('data-beat', 'stamp');
    await page.screenshot({ path: info.outputPath('stride-stamp.png') });
    await runClock(page, 320);
    await expect(fx).toHaveAttribute('data-beat', 'title');
    await runClock(page, 300);
    await expect(fx).toHaveAttribute('data-beat', 'line');
    await page.screenshot({ path: info.outputPath('stride-line.png') });
    await page.clock.fastForward(1100);
    await expect(fx).toHaveCount(0);

    await expect(page.getByTestId('switch-walk')).toBeChecked();
    await expect(page.getByTestId('hint-walk')).toHaveText('Couch Escape unlocked');
    await expect(page.getByTestId('play-walk')).toBeVisible();
    await page.screenshot({ path: info.outputPath('walk-unlocked.png') });

    // Taken back and ticked again, it plays again, and a tap past the first moments skips it.
    await page.getByTestId('switch-walk').tap();
    await expect(page.getByTestId('switch-walk')).not.toBeChecked();
    await page.getByTestId('switch-walk').tap();
    await expect(fx).toHaveAttribute('data-effect', 'stride-dash');
    await runClock(page, 500);
    await fx.tap();
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-walk')).toBeChecked();
  } finally {
    await server.close();
  }
});

test('Couch Escape: alternating thumbs outrun the Couch Wraith, slowing lets its hands close in, and 5 seconds at top speed wind up a kick whose x-ray breaks the couch in three', async ({ page }, info) => {
  test.setTimeout(300_000);
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'walk');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);

    await page.getByTestId('play-walk').tap();
    await expect(page.getByTestId('activity')).toHaveAttribute('data-activity', 'couch-escape');
    const stage = page.getByTestId('couch-stage');
    // The game loads its code after the tap; it waits for the first footfall.
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await runClock(page, 100);
    await page.screenshot({ path: info.outputPath('couch-ready.png') });
    await runClock(page, 1000);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(stage).toHaveAttribute('data-gap', '0.50');

    // One thumb over and over: the first tap is a stride, the rest stumbles, and standing still lets it grab you.
    await run(page, 6, 100, 'left');
    await expect(stage).toHaveAttribute('data-state', 'running');
    await expect(stage).toHaveAttribute('data-strides', '1');
    await expect(stage).toHaveAttribute('data-stumbles', '5');
    // The last stumble is still tripping the runner.
    await expect(stage).toHaveAttribute('data-trip', '1');
    await page.screenshot({ path: info.outputPath('couch-trip.png') });
    // Its hands reach further as the gap closes.
    expect(await num(stage, 'reach')).toBeGreaterThan(0.2);
    await page.screenshot({ path: info.outputPath('couch-closing-in.png') });
    await runClock(page, 2500);
    // While it closed in, its grabs wound up and lunged.
    expect(await num(stage, 'grabs')).toBeGreaterThan(0);
    await expect(stage).toHaveAttribute('data-state', 'caught');
    await expect(stage).toHaveAttribute('data-catches', '1');
    await page.screenshot({ path: info.outputPath('couch-grabbed.png') });
    await runClock(page, 1700);
    await expect(stage).toHaveAttribute('data-state', 'ready');

    // Five alternating taps a second: top speed, the Wraith falls back and the kick meter fills.
    await run(page, 14, 200);
    await expect(stage).toHaveAttribute('data-top', '1');
    expect(await num(stage, 'speed')).toBeGreaterThan(0.8);
    expect(await num(stage, 'gap')).toBeGreaterThan(0.5);
    expect(await num(stage, 'kick')).toBeGreaterThan(0.2);
    await page.screenshot({ path: info.outputPath('couch-top-speed.png') });

    // Kept up, it winds up within about 5 seconds of top speed: slow motion, the camera closing on the runner.
    await run(page, 40, 200, 'alternate', async () => (await stage.getAttribute('data-state')) !== 'running');
    await expect(stage).toHaveAttribute('data-state', 'windup');
    // The kit reports the wind-up's slow motion from the frame after it starts.
    await runClock(page, 34);
    await expect(stage).toHaveAttribute('data-state', 'windup');
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await expect(stage).toHaveAttribute('data-impact-frames', '0');
    for (let i = 0; i < 30 && (await num(stage, 'zoom')) < 0.25; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'windup');
    expect(await num(stage, 'zoom')).toBeGreaterThan(0.25);
    await page.screenshot({ path: info.outputPath('couch-windup.png') });

    // Then the leap.
    await stepUntil(page, stage, 'data-state', 'kick');
    await expect(stage).toHaveAttribute('data-zoom', '0.00');
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('couch-kick.png') });

    // Contact: a Finisher, eight impact frames in its freeze.
    await stepUntil(page, stage, 'data-impact-hit', 'finisher');
    await expect(stage).toHaveAttribute('data-state', 'xray');
    await expect(stage).toHaveAttribute('data-kicks', '1');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-xray', '0');
    await expect(stage).toHaveAttribute('data-impact', /black|white|ink|tint/);
    await page.screenshot({ path: info.outputPath('couch-impact.png') });

    // The x-ray: three beats, each a break with its own impact frame, the world held still throughout.
    await stepUntil(page, stage, 'data-impact-frames', '8');
    await expect(stage).toHaveAttribute('data-breaks', '0');
    for (const n of [1, 2, 3]) {
      await stepUntil(page, stage, 'data-impact-frames', String(8 + n));
      await expect(stage).toHaveAttribute('data-breaks', String(n));
      await expect(stage).toHaveAttribute('data-xray', '1');
      await expect(stage).toHaveAttribute('data-impact', 'tint');
      await expect(stage).toHaveAttribute('data-hitstop', '1');
      await page.screenshot({ path: info.outputPath(`couch-xray-${n}-frame.png`) });
      await runClock(page, 200);
      await expect(stage).toHaveAttribute('data-xray', '1');
      await expect(stage).toHaveAttribute('data-impact', '');
      await expect(stage).toHaveAttribute('data-impact-frames', String(8 + n));
      await page.screenshot({ path: info.outputPath(`couch-xray-${n}.png`) });
    }

    // Back to colour: it bursts off the foot into stuffing, springs and scraps, in slow motion at first.
    await stepUntil(page, stage, 'data-state', 'burst');
    await expect(stage).toHaveAttribute('data-xray', '0');
    await expect(stage).toHaveAttribute('data-breaks', '3');
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await runClock(page, 100);
    await page.screenshot({ path: info.outputPath('couch-burst.png') });
    await runClock(page, 500);
    expect(await num(stage, 'stuffing')).toBeGreaterThan(50);
    await page.screenshot({ path: info.outputPath('couch-stuffing.png') });

    // It sews itself back together and the game is ready to play again.
    await runClock(page, 3600);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(stage).toHaveAttribute('data-gap', '0.50');
    await expect(stage).toHaveAttribute('data-kick', '0.00');
    await run(page, 2, 200);
    await expect(stage).toHaveAttribute('data-state', 'running');

    // At 4 AM the night is over: the next read closes the game and the Play button goes.
    await refreshAfter4am(page, server);
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('play-walk')).toHaveCount(0);
  } finally {
    await server.close();
  }
});

// Intent: a bug fixed with this change. The dashboard refreshes every 30 seconds and when the tab comes back, so
// two refreshes can overlap; an older one's answer, given before 4 AM but arriving after a newer one's, reopened
// the game and its Play button for a night that had ended.
test('an older refresh answering late does not bring back a game that 4 AM closed', async ({ page }) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'walk');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    // Counts the page's reads of /api/today; this runs before the dashboard's own read of the same answer.
    await page.addInitScript(() => {
      const json = Response.prototype.json;
      const w = window as unknown as { todayReads: number };
      w.todayReads = 0;
      Response.prototype.json = function () {
        const read = json.call(this);
        if (new URL(this.url).pathname === '/api/today') void read.then(() => w.todayReads++, () => {});
        return read;
      };
    });
    const todayReads = () => page.evaluate(() => (window as unknown as { todayReads: number }).todayReads);
    await openAt(page, server.url, TEN_PM);
    await page.getByTestId('play-walk').tap();
    await expect(page.getByTestId('activity')).toHaveCount(1);

    // The next refresh is answered by the server at once, before 4 AM, but its answer is held back.
    let answered!: () => void;
    const staleAnswered = new Promise<void>((r) => (answered = r));
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    let held = false;
    await page.route('**/api/today', async (route) => {
      if (held) return route.fallback();
      held = true;
      const res = await server.fetch(route.request());
      answered();
      await released;
      await route.fulfill(res);
    });
    await page.clock.fastForward(30_000);
    await staleAnswered;

    // A newer refresh after 4 AM closes the game.
    await refreshAfter4am(page, server);
    await expect(page.getByTestId('activity')).toHaveCount(0);

    // Then the older answer arrives and the dashboard reads it. A message posted after that read arrives after
    // the render React schedules from it, so the checks below see what the stale answer did.
    const before = await todayReads();
    release();
    await expect.poll(todayReads).toBe(before + 1);
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => done();
          channel.port2.postMessage(null);
        }),
    );
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('play-walk')).toHaveCount(0);
  } finally {
    await server.close();
  }
});
