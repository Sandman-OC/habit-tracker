// Intent (the nine-habits plan, sleep piece, for the owner's habit "Slept 7.5
// hours"): ticking it plays Full Recharge, where the screen dims to night
// blue, a crescent moon drops onto the row, a battery fills to full with a
// power-up flash and FULLY RESTED; a tap skips it. The tick unlocks Lights
// Out against the Doomscroller: swipe its notification bubbles away, and
// between waves hold to wind up a pillow and let go to slam it; three slams
// burst it into white feathers, and it resets to play again. The owner
// chose the clean style: feathers and white sparks, no blood.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-17T11:00:00.000Z';

/** Swipes a finger across each bubble the Doomscroller throws, frame by frame, until the wave is gone. */
async function swipeWaveAway(page: Page, stage: Locator) {
  for (let i = 0; i < 400; i++) {
    if ((await stage.getAttribute('data-state')) !== 'wave') return;
    const target = await stage.getAttribute('data-target');
    if (target) {
      const [x, y] = target.split(',').map(Number) as [number, number];
      await page.mouse.move(x - 90, y + 10);
      await page.mouse.down();
      await runClock(page, 16);
      await page.mouse.move(x, y);
      await runClock(page, 16);
      await page.mouse.move(x + 90, y - 10);
      await page.mouse.up();
    }
    await runClock(page, 50);
  }
}

/**
 * Holds a finger down long enough to wind the pillow all the way, then lets
 * go and steps until it lands with an impact frame. onWound runs while it is
 * held at full wind-up, for a picture.
 */
async function slamPillow(page: Page, stage: Locator, onWound?: () => Promise<void>) {
  const { width, height } = page.viewportSize()!;
  const slams = Number(await stage.getAttribute('data-slams'));
  const frames = Number(await stage.getAttribute('data-impact-frames'));
  await page.mouse.move(width / 2, height * 0.7);
  await page.mouse.down();
  await runClock(page, 1000);
  await expect(stage).toHaveAttribute('data-state', 'windup');
  await expect(stage).toHaveAttribute('data-charge', '1.00');
  await onWound?.();
  await page.mouse.up();
  await runClock(page, 16);
  await expect(stage).toHaveAttribute('data-state', 'slamming');
  for (let i = 0; i < 30 && Number(await stage.getAttribute('data-slams')) === slams; i++) await runClock(page, 16);
  await expect(stage).toHaveAttribute('data-slams', String(slams + 1));
  expect(Number(await stage.getAttribute('data-impact-frames'))).toBeGreaterThan(frames);
}

test('ticking Slept 7.5 hours plays Full Recharge: night blue, the moon on the row, the battery filling, the flash and FULLY RESTED; a tap skips it', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-sleep')).toHaveText('Daily · tick for Full Recharge');
    await expect(page.getByTestId('play-sleep')).toHaveCount(0);

    await page.getByTestId('switch-sleep').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'full-recharge');
    await expect(fx).toHaveAttribute('aria-label', 'Slept 7.5 hours: Full Recharge, FULLY RESTED, DONE TONIGHT. Tap to skip.');
    await runClock(page, 100);
    await expect(fx).toHaveAttribute('data-beat', 'dusk');
    await runClock(page, 350);
    await expect(fx).toHaveAttribute('data-beat', 'moon');
    await page.screenshot({ path: info.outputPath('recharge-moon.png') });
    await runClock(page, 550);
    await expect(fx).toHaveAttribute('data-beat', 'charge');
    await page.screenshot({ path: info.outputPath('recharge-charging.png') });
    await runClock(page, 330);
    await expect(fx).toHaveAttribute('data-beat', 'flash');
    await page.screenshot({ path: info.outputPath('recharge-flash.png') });
    await runClock(page, 300);
    await expect(fx).toHaveAttribute('data-beat', 'rested');
    await page.screenshot({ path: info.outputPath('recharge-rested.png') });
    await page.clock.fastForward(800);
    await expect(fx).toHaveCount(0);

    await expect(page.getByTestId('switch-sleep')).toBeChecked();
    await expect(page.getByTestId('hint-sleep')).toHaveText('Lights Out unlocked');
    await expect(page.getByTestId('play-sleep')).toBeVisible();

    // Take the tick back and tick again: it plays again, and a tap skips it.
    await page.getByTestId('switch-sleep').tap();
    await expect(page.getByTestId('switch-sleep')).not.toBeChecked();
    await page.getByTestId('switch-sleep').tap();
    await expect(fx).toHaveAttribute('data-effect', 'full-recharge');
    await runClock(page, 400);
    await fx.tap();
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-sleep')).toBeChecked();
  } finally {
    await server.close();
  }
});

test('Lights Out by touch: swipe the notification waves away, a tap only flops the pillow, three wound-up slams burst the Doomscroller into feathers and it comes back', async ({ page }, info) => {
  test.setTimeout(240_000);
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'sleep');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);

    await page.getByTestId('play-sleep').tap();
    await expect(page.getByTestId('activity')).toHaveAttribute('data-activity', 'lights-out');
    const stage = page.getByTestId('lights-out-stage');
    // The game loads its code after the tap; step the clock only once it has started.
    await expect(stage).toHaveAttribute('data-state', 'wave');
    await expect(stage).toHaveAttribute('data-slams', '0');
    await runClock(page, 1600);
    await expect(stage).not.toHaveAttribute('data-in-flight', '0');
    await page.screenshot({ path: info.outputPath('lights-out-wave.png') });

    // A press during a wave winds nothing up: holding is for between waves.
    const { width, height } = page.viewportSize()!;
    await page.touchscreen.tap(width / 2, height * 0.7);
    await expect(stage).toHaveAttribute('data-state', 'wave');

    await swipeWaveAway(page, stage);
    await expect(stage).toHaveAttribute('data-state', 'open');
    expect(Number(await stage.getAttribute('data-swiped'))).toBeGreaterThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('lights-out-open.png') });

    // A quick tap only flops the pillow.
    await page.touchscreen.tap(width / 2, height * 0.7);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-flops', '1');
    await expect(stage).toHaveAttribute('data-state', 'open');
    await expect(stage).toHaveAttribute('data-slams', '0');

    // Hold to wind up, let go to slam: an impact frame, and the next wave comes.
    await slamPillow(page, stage, () => page.screenshot({ path: info.outputPath('lights-out-windup.png') }).then(() => undefined));
    await page.screenshot({ path: info.outputPath('lights-out-slam-impact.png') });
    await runClock(page, 900);
    await expect(stage).toHaveAttribute('data-state', 'wave');
    await expect(stage).toHaveAttribute('data-wave', '2');

    // Two more waves and two more slams: the third bursts it into feathers.
    await swipeWaveAway(page, stage);
    await slamPillow(page, stage);
    await runClock(page, 900);
    await swipeWaveAway(page, stage);
    await slamPillow(page, stage);
    await expect(stage).toHaveAttribute('data-state', 'burst');
    await expect(stage).toHaveAttribute('data-bursts', '1');
    await runClock(page, 450);
    await page.screenshot({ path: info.outputPath('lights-out-feathers.png') });

    // It resets to play again: a new Doomscroller drifts in and throws its first wave.
    await runClock(page, 3400);
    await expect(stage).toHaveAttribute('data-state', 'wave');
    await expect(stage).toHaveAttribute('data-slams', '0');
    await expect(stage).toHaveAttribute('data-wave', '1');
    await expect(stage).toHaveAttribute('data-bursts', '1');

    await page.getByTestId('activity-close').tap();
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('switch-sleep')).toBeChecked();
  } finally {
    await server.close();
  }
});
