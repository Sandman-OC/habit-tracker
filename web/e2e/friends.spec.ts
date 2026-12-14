// Intent (HAT-41 plan, friends piece): ticking Friends hang out plays Squad
// Up: friend silhouettes leap in from both sides of the row, a high-five
// clap sends a white shockwave, パァン, SQUAD UP, then the week line (QUOTA
// MET on the tick that meets it, OPTIONAL EXTRA past it); a tap skips it.
// Once ticked, Play opens Tag Team against the Loner Shade: friends' hands
// slide in from the sides, a tap as one reaches the centre ring lands a
// high-five, clean timing charges a team meter, and a full meter fires a
// team blast that scatters the shade into confetti; each hang-out this week
// adds one friend. The captain chose clean: white sparks and confetti.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const MON_9PM = '2026-12-14T10:00:00.000Z';
const TUE_9PM = '2026-12-15T10:00:00.000Z';
const SQUAD_UP_RUN_MS = 2200;

/** A streak of 4 with tonight checked in, and friends ticked on each of `nights` this week, rewards seen. */
async function friendsServer(nights: string[]) {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  for (const at of nights) {
    server.setNow(at);
    server.service.markSeen(server.service.checkIn('tap', 'friends').checkin.id);
  }
  server.setNow(THU_10PM);
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
  return server;
}

async function stageData(stage: Locator) {
  return stage.evaluate((el) => ({ ...(el as HTMLElement).dataset }));
}

/** Runs the paused clock until the next hand reaches the ring, plus `offsetMs`, then taps with a finger. */
async function tapOnHand(page: Page, stage: Locator, offsetMs: number) {
  const s = await stageData(stage);
  expect(s.nextArriveMs).not.toBe('');
  await runClock(page, Math.max(0, Number(s.nextArriveMs) + offsetMs));
  await page.touchscreen.tap(Number(s.ringX), Number(s.ringY));
  await runClock(page, 16);
}

test('the friends tick that meets the week plays Squad Up: the leap, the clap’s white shockwave, SQUAD UP and QUOTA MET; then Play opens Tag Team', async ({ page }, info) => {
  test.slow();
  const server = await friendsServer([]);
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('hint-friends')).toHaveText('0 / 1 this week');
    await expect(page.getByTestId('play-friends')).toHaveCount(0);

    await page.getByTestId('switch-friends').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'squad-up');
    await expect(fx).toHaveAttribute('aria-label', 'Friends hang out: Squad Up, QUOTA MET · 1 / 1 THIS WEEK. Tap to skip.');
    await runClock(page, 250);
    await expect(fx).toHaveAttribute('data-beat', 'leap');
    await page.screenshot({ path: info.outputPath('squad-leap.png') });
    await runClock(page, 190);
    await expect(fx).toHaveAttribute('data-beat', /clap|shockwave/);
    await page.screenshot({ path: info.outputPath('squad-clap.png') });
    await runClock(page, 400);
    await expect(fx).toHaveAttribute('data-beat', 'squad');
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('squad-quota-met.png') });

    await page.clock.fastForward(SQUAD_UP_RUN_MS);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('switch-friends')).toBeChecked();
    await expect(page.getByTestId('hint-friends')).toHaveText('1 / 1 this week');

    await page.getByTestId('play-friends').tap();
    await expect(page.getByTestId('tag-team')).toHaveAttribute('data-step', 'ready');
    await expect(page.getByTestId('tag-friends')).toHaveText('1 FRIENDONE PER HANG-OUT THIS WEEK');
  } finally {
    await server.close();
  }
});

test('a friends tick past the week’s quota plays Squad Up with its OPTIONAL EXTRA line, and a tap skips it', async ({ page }, info) => {
  const server = await friendsServer([MON_9PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('switch-friends').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'squad-up');
    await expect(fx).toHaveAttribute('aria-label', 'Friends hang out: Squad Up, OPTIONAL EXTRA · 2 / 1 THIS WEEK. Tap to skip.');
    await runClock(page, 1100);
    await page.screenshot({ path: info.outputPath('squad-optional-extra.png') });
    await fx.tap();
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('hint-friends')).toHaveText('2 / 1 this week · +1 extra');
  } finally {
    await server.close();
  }
});

test('Tag Team by touch: three hang-outs bring three friends; a mistimed tap misses, six on-time high-fives fill the meter, the team blast scatters the Loner Shade and it re-forms', async ({ page }, info) => {
  test.setTimeout(240_000);
  const server = await friendsServer([MON_9PM, TUE_9PM, THU_10PM]);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-friends').tap();
    await expect(page.getByTestId('tag-friends')).toHaveText('3 FRIENDSONE PER HANG-OUT THIS WEEK');
    expect(await page.getByTestId('tag-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('tag-ready.png') });
    await page.getByTestId('tag-start').tap();
    const stage = page.getByTestId('tag-stage');
    await expect(stage).toHaveAttribute('data-state', 'play');
    await expect(stage).toHaveAttribute('data-friends', '3');
    const grey = Number((await stageData(stage)).saturation);

    // A third of a second early is a miss: nothing charges.
    await tapOnHand(page, stage, -330);
    await expect(stage).toHaveAttribute('data-grade', 'miss');
    await expect(stage).toHaveAttribute('data-misses', '1');
    await expect(stage).toHaveAttribute('data-meter', '0.000');

    // On the hand's arrival: PERFECT, and the meter and the scene's colour climb.
    await tapOnHand(page, stage, 0);
    await expect(stage).toHaveAttribute('data-grade', 'perfect');
    await expect(stage).toHaveAttribute('data-hits', '1');
    expect(Number((await stageData(stage)).meter)).toBeGreaterThan(0);
    await runClock(page, 300);
    expect(Number((await stageData(stage)).saturation)).toBeGreaterThan(grey);
    await page.screenshot({ path: info.outputPath('tag-high-five.png') });

    // Five more on time: with three friends, six PERFECT high-fives fire the team blast.
    for (let i = 0; i < 4; i++) {
      await tapOnHand(page, stage, 0);
      await expect(stage).toHaveAttribute('data-grade', 'perfect');
    }
    await expect(stage).toHaveAttribute('data-state', 'play');
    const s = await stageData(stage);
    await runClock(page, Math.max(0, Number(s.nextArriveMs) - 200));
    await page.screenshot({ path: info.outputPath('tag-hand-coming.png') });
    await runClock(page, 200);
    await page.touchscreen.tap(Number(s.ringX), Number(s.ringY));
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'blast');
    await expect(stage).toHaveAttribute('data-perfects', '6');
    await expect(stage).toHaveAttribute('data-blasts', '1');

    // The beam reaches the shade and it bursts: a white flash, then confetti.
    for (let i = 0; i < 30 && (await stage.getAttribute('data-flash')) !== '1'; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-flash', '1');
    await runClock(page, 350);
    await page.screenshot({ path: info.outputPath('tag-team-blast.png') });

    // The shade gathers itself again and the hands come back, the meter empty.
    await runClock(page, 3500);
    await expect(stage).toHaveAttribute('data-state', 'play');
    await expect(stage).toHaveAttribute('data-meter', '0.000');
    await runClock(page, 400);
    await page.screenshot({ path: info.outputPath('tag-again.png') });

    await page.getByRole('button', { name: 'Leave Tag Team' }).tap();
    await expect(page.getByTestId('tag-team')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
