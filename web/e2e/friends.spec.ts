// Intent (the nine-habits plan, friends piece): ticking Friends hang out plays Squad
// Up: friend silhouettes leap in from both sides of the row, a high-five
// clap sends a white shockwave, パァン, SQUAD UP, then the week line (QUOTA
// MET on the tick that meets it, OPTIONAL EXTRA past it); a tap skips it.
// Once ticked, Play opens Tag Team against the Loner Shade: friends' hands
// slide in from the sides, a tap as one reaches the centre ring lands a
// high-five, clean timing charges a meter; each hang-out this week adds one
// friend. The owner chose clean: white sparks and confetti, no blood.
// The second-round games plan, part 7, from the owner's "make the high 5s charge your
// energy, once completed, me and a friend charge do a Kamehameha wave against
// the enemy. Very dramatic, many crazy impact frames": a full ENERGY meter
// shows HOLD TO CHARGE, a short tap does not fire, holding then letting go
// fires the Twin Wave, its break-through shows 10 impact frames, the shade
// blows apart into dark fragments and re-forms.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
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


/**
 * One finger pressed on (or lifted from) the stage, as touch pointer events.
 * Playwright's touchscreen only taps, so a hold is dispatched as the events
 * the iPhone's browser sends, as clean.spec.ts does for a stroke.
 */
async function touch(stage: Locator, type: 'pointerdown' | 'pointerup', x: number, y: number) {
  await stage.evaluate(
    (el, e) => el.dispatchEvent(new PointerEvent(e.type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: e.x, clientY: e.y, bubbles: true, cancelable: true })),
    { type, x, y },
  );
}

test('Tag Team by touch: three hang-outs bring three friends; a mistimed tap misses, six on-time high-fives fill the ENERGY meter, a short tap does not fire, a held charge let go fires the Twin Wave through 10 impact frames, the Loner Shade blows apart into fragments and re-forms', async ({ page }, info) => {
  test.setTimeout(300_000);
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

    // Four more on time, then a look at the grown aura before the sixth.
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

    // With three friends the sixth PERFECT fills the meter: the hands stop and HOLD TO CHARGE asks for a hold.
    await expect(stage).toHaveAttribute('data-perfects', '6');
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(stage).toHaveAttribute('data-prompt', 'HOLD TO CHARGE');
    await runClock(page, 700);
    await expect(stage).toHaveAttribute('data-next-arrive-ms', '');
    await page.screenshot({ path: info.outputPath('tag-hold-to-charge.png') });

    // A short tap does not fire.
    await page.touchscreen.tap(Number(s.ringX), Number(s.ringY));
    await runClock(page, 300);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(stage).toHaveAttribute('data-blasts', '0');
    await expect(stage).toHaveAttribute('data-prompt', 'HOLD TO CHARGE');

    // Holding grows the ball; at 1.5 s it is full and asks to be let go.
    await touch(stage, 'pointerdown', 200, 300);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'charging');
    await runClock(page, 750);
    const half = Number((await stageData(stage)).charge);
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
    await page.screenshot({ path: info.outputPath('tag-charging.png') });
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-charge', '1.00');
    await expect(stage).toHaveAttribute('data-prompt', 'LET GO!');
    await page.screenshot({ path: info.outputPath('tag-let-go.png') });

    // Letting go fires the Twin Wave; the shade braces and is driven back.
    const framesBefore = Number((await stageData(stage)).impactFrames);
    await touch(stage, 'pointerup', 200, 300);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'wave');
    await expect(stage).toHaveAttribute('data-blasts', '1');
    await runClock(page, 400);
    expect(Number((await stageData(stage)).push)).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath('tag-twin-wave.png') });

    // It breaks through: a freeze with 10 impact frames over 1.2 s.
    for (let i = 0; i < 40 && (await stage.getAttribute('data-hitstop')) !== '1'; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-state', 'burst');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    for (let t = 0; t < 1250; t += 16) {
      await runClock(page, 16);
      if (t === 480) await page.screenshot({ path: info.outputPath('tag-impact-frame.png') });
    }
    expect(Number((await stageData(stage)).impactFrames) - framesBefore).toBe(10);
    await expect(stage).toHaveAttribute('data-hitstop', '0');

    // It blows apart into dozens of dark fragments across the screen, under a white-out.
    expect(Number((await stageData(stage)).fragments)).toBeGreaterThanOrEqual(24);
    await expect(stage).toHaveAttribute('data-crater', '1');
    await page.screenshot({ path: info.outputPath('tag-white-out.png') });
    await runClock(page, 1200);
    await page.screenshot({ path: info.outputPath('tag-blown-apart.png') });
    await runClock(page, 1800);
    await page.screenshot({ path: info.outputPath('tag-crater.png') });

    // About 3 s later it gathers itself back from its fragments; the hands come back, the meter empty.
    for (let i = 0; i < 120 && (await stage.getAttribute('data-state')) !== 'reform'; i++) await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-state', 'reform');
    await runClock(page, 500);
    await page.screenshot({ path: info.outputPath('tag-re-forming.png') });
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-state', 'play');
    await expect(stage).toHaveAttribute('data-meter', '0.000');
    await expect(stage).toHaveAttribute('data-fragments', '0');
    await runClock(page, 400);
    await page.screenshot({ path: info.outputPath('tag-again.png') });

    await page.getByRole('button', { name: 'Leave Tag Team' }).tap();
    await expect(page.getByTestId('tag-team')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
