// Intent (HAT-20 plan, water piece, and the captain's words: "checking
// 'drink water' plays an animation of some crazy impact frame anime water
// move animation, sound and vibration if possible"): ticking Drink water
// plays Tidal Burst, a wave that sweeps the screen, lands on the row as a
// black-and-white impact frame and splashes, printing HYDRATED; the tick
// unlocks Tidal Cannon, where holding sprays and dragging aims at the
// Drought Ghoul, a PSI gauge builds while the stream is on it, the ghoul
// swells and bends, and at full pressure it bursts and a new one rises.
// The captain chose clean for every activity: water, clay and white sparks.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-17T11:00:00.000Z';

async function ghoulAt(stage: Locator) {
  return stage.evaluate((el) => {
    const s = (el as HTMLElement).dataset;
    return { x: Number(s.ghoulX), y: Number(s.ghoulY) };
  });
}

/** Keeps the finger on the ghoul's belly frame by frame, as a thumb follows it, until done() or the frames run out. */
async function sprayAtGhoul(page: Page, stage: Locator, frames: number, done: () => Promise<boolean>) {
  for (let i = 0; i < frames; i++) {
    const g = await ghoulAt(stage);
    await page.mouse.move(g.x, g.y);
    await runClock(page, 16);
    if (await done()) return;
  }
}

test('ticking Drink water plays Tidal Burst: the wave, a black-and-white impact frame on the row, the splash and HYDRATED', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-water')).toHaveText('Daily · tick for Tidal Burst');
    await expect(page.getByTestId('play-water')).toHaveCount(0);

    await page.getByTestId('switch-water').tap();
    const fx = page.getByTestId('effect');
    // Tidal Burst's code loads on the tap; a loaded machine has taken over 5 seconds, so it gets openAt's cold-load allowance.
    await expect(fx).toHaveAttribute('data-effect', 'tidal-burst', { timeout: 20_000 });
    await expect(fx).toHaveAttribute('aria-label', 'Drink water: Tidal Burst, HYDRATED. Tap to skip.');
    await runClock(page, 300);
    await expect(fx).toHaveAttribute('data-beat', 'wave');
    await page.screenshot({ path: info.outputPath('tidal-wave.png') });
    await runClock(page, 320);
    await expect(fx).toHaveAttribute('data-beat', 'impact-black');
    await page.screenshot({ path: info.outputPath('tidal-impact.png') });
    await runClock(page, 50);
    await expect(fx).toHaveAttribute('data-beat', 'impact-white');
    await runClock(page, 400);
    await expect(fx).toHaveAttribute('data-beat', 'splash');
    await page.screenshot({ path: info.outputPath('tidal-splash.png') });
    await page.clock.fastForward(1400);
    await expect(fx).toHaveCount(0);

    await expect(page.getByTestId('switch-water')).toBeChecked();
    await expect(page.getByTestId('hint-water')).toHaveText('Tidal Cannon unlocked');
    await expect(page.getByTestId('play-water')).toBeVisible();
  } finally {
    await server.close();
  }
});

test('Tidal Cannon: holding on the Drought Ghoul builds the PSI gauge until it swells, bends and bursts; aiming beside it builds nothing', async ({ page }, info) => {
  test.setTimeout(180_000);
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'water');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);

    await page.getByTestId('play-water').tap();
    await expect(page.getByTestId('cannon')).toHaveAttribute('data-step', 'ready');
    expect(await page.getByTestId('cannon-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('cannon-ready.png') });
    await page.getByTestId('cannon-start').tap();
    const stage = page.getByTestId('cannon-stage');
    // The game loads its code after the tap, over 5 seconds on a loaded machine; step the clock only once it has started.
    await expect(stage).toHaveAttribute('data-state', 'rising', { timeout: 20_000 });
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-state', 'standing');
    await expect(stage).toHaveAttribute('data-psi', '0');
    await page.screenshot({ path: info.outputPath('cannon-standing.png') });

    // Aimed at the sky beside it: the stream flies but nothing builds.
    const g = await ghoulAt(stage);
    await page.mouse.move(g.x, g.y + 200);
    await page.mouse.down();
    await page.mouse.move(g.x < 200 ? g.x + 180 : g.x - 180, 40);
    await runClock(page, 500);
    await expect(stage).toHaveAttribute('data-spraying', '1');
    await expect(stage).toHaveAttribute('data-hitting', '0');
    await expect(stage).toHaveAttribute('data-psi', '0');

    // Dragged onto the ghoul and held there: pressure builds, it soaks, swells and bends.
    await sprayAtGhoul(page, stage, 150, async () => Number(await stage.getAttribute('data-pressure')) >= 0.5);
    await expect(stage).toHaveAttribute('data-hitting', '1');
    expect(Number(await stage.getAttribute('data-psi'))).toBeGreaterThanOrEqual(60);
    expect(Number(await stage.getAttribute('data-swell'))).toBeGreaterThan(1.2);
    expect(Number(await stage.getAttribute('data-distortion'))).toBeGreaterThan(0.1);
    // Crossing the gauge's first third played a beat with its impact frame.
    await expect(stage).toHaveAttribute('data-beats', '1');
    expect(Number(await stage.getAttribute('data-impact-frames'))).toBeGreaterThanOrEqual(2);
    await page.screenshot({ path: info.outputPath('cannon-spraying.png') });

    // Full pressure: the burst, its hit-stop and impact frame, then a new ghoul rises.
    await sprayAtGhoul(page, stage, 150, async () => (await stage.getAttribute('data-state')) === 'burst');
    await expect(stage).toHaveAttribute('data-state', 'burst');
    await expect(stage).toHaveAttribute('data-bursts', '1');
    await expect(stage).toHaveAttribute('data-beats', '2');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', /white|black/);
    await page.screenshot({ path: info.outputPath('cannon-burst-impact.png') });
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('cannon-burst.png') });
    await page.mouse.up();
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-spraying', '0');
    await runClock(page, 3200);
    await expect(stage).toHaveAttribute('data-state', 'standing');
    await expect(stage).toHaveAttribute('data-psi', '0');
    await expect(stage).toHaveAttribute('data-bursts', '1');

    // Back to tonight's checklist, with the habit still ticked.
    await page.getByRole('button', { name: 'Leave the Tidal Cannon' }).tap();
    await expect(page.getByTestId('cannon')).toHaveCount(0);
    await expect(page.getByTestId('switch-water')).toBeChecked();
  } finally {
    await server.close();
  }
});
