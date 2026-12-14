// Intent (approved plan, "The phone screen" and the dashboard brief): one
// screen with the streak and tier, a flame that flickers after 6 PM and warns
// STREAK IN DANGER after 9 PM while tonight is open, the next-tier countdown,
// tonight's check-in as a real iOS switch that checks in on tap, Strike the
// Slacker playable only after it (since the HAT-20 checklist, from the
// check-in row's Play button), 26 weeks of nights, best and total.
import { expect, test } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { breakSeal, openAt, runClock } from './helpers.ts';

// Monday 14 December 2026, Sydney summer time (UTC+11).
const FIVE_PM = '2026-12-14T06:00:00.000Z';
const SEVEN_PM = '2026-12-14T08:00:00.000Z';
const NINE_OH_FIVE_PM = '2026-12-14T10:05:00.000Z';
const TEN_PM = '2026-12-14T11:00:00.000Z';
const ONE_AM = '2026-12-14T14:00:00.000Z'; // 1 AM Tuesday still belongs to Monday's night

test('the check-in is a real switch; tapping its row checks in, plays the seal slam and unlocks Strike the Slacker', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: false, earlierRun: 9 });
  try {
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('streak-number')).toHaveText('4');
    await expect(page.getByTestId('tier-name')).toHaveText('IGNITE');
    await expect(page.getByTestId('countdown')).toHaveText('3 nights to FURY (7)');
    await expect(page.getByTestId('danger')).toHaveText('STREAK IN DANGER');
    await expect(page.getByTestId('totals')).toHaveText('Best 9 · Total 13');
    await expect(page.getByTestId('play-check-in')).toHaveCount(0);
    await expect(page.getByTestId('sealed-reward')).toHaveCount(0);
    await expect(page.locator('[data-night].lit')).toHaveCount(13);
    await expect(page.locator('[data-night="2026-12-14"]')).toHaveClass(/tonight open/);
    await page.screenshot({ path: info.outputPath('before-check-in-10pm.png') });

    const target = page.getByTestId('switch-check-in');
    expect(await target.evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await expect(target).not.toBeChecked();

    await page.getByTestId('row-check-in').getByText('Evening check-in').tap();
    const effect = page.getByTestId('effect');
    await expect(effect).toHaveAttribute('data-tier', 'Ignite');
    await expect(effect).toHaveAttribute('data-night', '5');
    await runClock(page, 2600);
    await expect(effect).toHaveCount(0);

    await expect(page.getByTestId('streak-number')).toHaveText('5');
    await expect(target).toBeChecked();
    await expect(page.getByTestId('danger')).toHaveCount(0);
    await expect(page.getByTestId('flame')).toHaveAttribute('data-state', 'lit');
    await expect(page.getByTestId('play-check-in')).toBeVisible();
    await expect(page.locator('[data-night="2026-12-14"]')).toHaveClass(/lit/);
    await expect(page.getByTestId('totals')).toHaveText('Best 9 · Total 14');
    await page.screenshot({ path: info.outputPath('after-check-in-10pm.png') });

    const history = await (await page.request.get(`${server.url}/api/history`)).json();
    expect(history.checkins.at(-1)).toMatchObject({ night: '2026-12-14', source: 'tap' });
    expect(history.checkins.at(-1).celebratedAt).not.toBeNull();
  } finally {
    await server.close();
  }
});

for (const c of [
  { at: FIVE_PM, label: '5 PM', state: 'calm', danger: false },
  { at: SEVEN_PM, label: '7 PM', state: 'flicker', danger: false },
  { at: NINE_OH_FIVE_PM, label: '9:05 PM', state: 'danger', danger: true },
  { at: ONE_AM, label: '1 AM', state: 'danger', danger: true },
]) {
  test(`at ${c.label} with tonight open the flame is ${c.state}`, async ({ page }, info) => {
    const server = await startHabitServer({ now: c.at, streak: 12, checkedTonight: false });
    try {
      await openAt(page, server.url, c.at);
      await expect(page.getByTestId('flame')).toHaveAttribute('data-state', c.state);
      await expect(page.getByTestId('danger')).toHaveCount(c.danger ? 1 : 0);
      await expect(page.getByTestId('tier-name')).toHaveText('FURY');
      await expect(page.getByTestId('countdown')).toHaveText('2 nights to RAMPAGE (14)');
      await page.screenshot({ path: info.outputPath(`flame-${c.label.replace(/[ :]/g, '').toLowerCase()}.png`) });
    } finally {
      await server.close();
    }
  });
}

test('a milestone night plays its longer cutscene once, within six seconds', async ({ page }, info) => {
  // Six seconds of frames with filters take about a minute in WebKit's software renderer.
  test.slow();
  const server = await startHabitServer({ now: TEN_PM, streak: 7, checkedTonight: true, tonightSource: 'chat' });
  try {
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('sealed-reward')).toContainText('MILESTONE REWARD');
    await page.screenshot({ path: info.outputPath('sealed-milestone.png') });
    await breakSeal(page);
    const effect = page.getByTestId('effect');
    await expect(effect).toHaveAttribute('data-variant', 'milestone');
    await runClock(page, 1200);
    await page.screenshot({ path: info.outputPath('milestone-count.png') });
    await runClock(page, 2700);
    await page.screenshot({ path: info.outputPath('milestone-title.png') });
    await runClock(page, 1000); // 4.9 s in: still playing, past an ordinary night's length
    await expect(effect).toBeAttached();
    await runClock(page, 1100); // 6.0 s
    await expect(effect).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId('dashboard')).toBeVisible();
    await expect(page.getByTestId('streak-number')).toHaveText('7');
    await expect(page.getByTestId('sealed-reward')).toHaveCount(0);
  } finally {
    await server.close();
  }
});

test('check-in #6 rolls a Critical: a second hit and a CRITICAL! banner', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 6, checkedTonight: true, tonightSource: 'chat' });
  try {
    await openAt(page, server.url, TEN_PM);
    await breakSeal(page);
    const effect = page.getByTestId('effect');
    await expect(effect).toHaveAttribute('data-variant', 'critical');
    await runClock(page, 860);
    await page.screenshot({ path: info.outputPath('critical.png') });
    await runClock(page, 1600);
    await expect(effect).toHaveCount(0);
  } finally {
    await server.close();
  }
});

test('any tap skips the effect and still marks the reward seen', async ({ page }) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 20, checkedTonight: true, tonightSource: 'chat' });
  try {
    await openAt(page, server.url, TEN_PM);
    await breakSeal(page);
    await runClock(page, 400);
    await page.getByTestId('effect').tap();
    await expect(page.getByTestId('effect')).toHaveCount(0);
    await expect(page.getByTestId('sealed-reward')).toHaveCount(0);
    const today = await (await page.request.get(`${server.url}/api/today`)).json();
    expect(today.celebrations).toEqual([]);
  } finally {
    await server.close();
  }
});

// Intent (HAT-20 plan, checklist piece): "Sealed rewards from chat work per
// habit": each habit with ticks logged by chat waits behind its own seal, in
// checklist order, and breaking it plays that habit's reward, not the
// check-in's seal slam.
test('ticks logged by chat wait behind one seal per habit, each playing its own reward', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    server.service.checkIn('chat', 'water');
    server.service.checkIn('chat', 'job-applications');
    server.service.checkIn('chat', 'job-applications');
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('streak-number')).toHaveText('4');

    const seal = page.getByTestId('sealed-reward');
    await expect(seal).toHaveAttribute('data-habit', 'water');
    await expect(seal).toContainText('DRINK WATER (2L) REWARD');
    await page.screenshot({ path: info.outputPath('sealed-water.png') });
    await breakSeal(page);
    await expect(page.getByTestId('effect')).toHaveAttribute('data-effect', 'tidal-burst');
    await page.clock.fastForward(2200);

    await expect(seal).toHaveAttribute('data-habit', 'job-applications');
    await expect(seal).toContainText('×2');
    await expect(seal).toContainText('2 / 5 THIS WEEK');
    await breakSeal(page);
    // Job applications has its own effect, Résumé Strike, and stamps both ticks at once.
    await expect(page.getByTestId('effect')).toHaveAttribute('data-effect', 'resume-strike');
    await expect(page.getByTestId('effect')).toHaveAttribute('aria-label', /SENT\. 2 \/ 5 THIS WEEK · ×2/);
    await runClock(page, 2400);
    await expect(seal).toHaveCount(0);
    const today = await (await page.request.get(`${server.url}/api/today`)).json();
    expect(today.celebrations).toEqual([]);
  } finally {
    await server.close();
  }
});

test('the sound switch stays off after a reload', async ({ page }) => {
  const server = await startHabitServer({ now: FIVE_PM, streak: 3, checkedTonight: false });
  try {
    await openAt(page, server.url, FIVE_PM);
    const sound = page.getByTestId('sound-switch');
    await expect(sound).toBeChecked();
    expect(await sound.evaluate((el) => el.hasAttribute('switch'))).toBe(true);
    await sound.tap();
    await expect(sound).not.toBeChecked();
    await page.reload();
    await expect(page.getByTestId('sound-switch')).not.toBeChecked();
  } finally {
    await server.close();
  }
});

// Intent (bug report): on the iPhone the Sound switch was slightly too large
// and cut into the word Sound. WebKit on Windows draws the switch as a small
// checkbox, so the test first gives it the box WebKit on iOS 26 lays a switch
// out in: 31 tall at the design's 64:28 ratio (RenderThemeCocoa.mm).
test('at an iPhone switch size, the sound switch leaves the word Sound uncovered', async ({ page }, info) => {
  const server = await startHabitServer({ now: FIVE_PM, streak: 12, checkedTonight: false });
  try {
    await openAt(page, server.url, FIVE_PM);
    await page.addStyleTag({ content: `[data-testid='sound-switch'] { width: ${(31 * 64) / 28}px; height: 31px; }` });
    const word = (await page.locator('.sound-toggle').getByText('Sound', { exact: true }).boundingBox())!;
    const drawn = (await page.getByTestId('sound-switch').boundingBox())!;
    expect(drawn.x).toBeGreaterThanOrEqual(word.x + word.width);
    const width = page.viewportSize()!.width;
    await page.screenshot({ path: info.outputPath('sound-switch-iphone-size.png'), clip: { x: width - 160, y: 0, width: 160, height: 64 } });
  } finally {
    await server.close();
  }
});

test('Add to Home Screen gets a standalone manifest and icons', async ({ page }) => {
  const server = await startHabitServer({ now: FIVE_PM, streak: 0, checkedTonight: false });
  try {
    await page.goto(server.url);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/apple-touch-icon.png');
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
    const manifest = await (await page.request.get(`${server.url}/manifest.webmanifest`)).json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    for (const icon of [...manifest.icons.map((i: { src: string }) => i.src), '/apple-touch-icon.png']) {
      const res = await page.request.get(`${server.url}${icon}`);
      expect(res.status(), icon).toBe(200);
      expect(res.headers()['content-type'], icon).toBe('image/png');
    }
    await expect(page.getByTestId('tier-name')).toHaveText('NO STREAK YET');
    await expect(page.getByTestId('flame')).toHaveAttribute('data-state', 'out');
  } finally {
    await server.close();
  }
});
