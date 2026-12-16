// Intent (approved plan, Strike the Slacker): unlocked by tonight's check-in
// and replayable all night; drag back from the fist and release to punch,
// drag length setting power and angle setting aim; damage grows with the
// streak tier; a KO plays the slow-motion finisher and K.O. banner, and the
// best KO time is kept on the phone.
// Intent (second round, the captain's words for the punching game): "higher
// impact feeling punches, very slow punch rate, more freeze and impact frame
// effects, really dramatic". The approved plan sets it: one punch at a time,
// the fist locked 2.5 s from release to ready while a ring fills, a pull while
// locked doing nothing; every hit the impact kit's Heavy hit (4 frames in a
// 320 ms freeze), a full pull 6 frames in a 500 ms freeze, then 0.6 s of slow
// motion; full pulls to the head K.O. in 4 at Transcend, with the Finisher,
// 2 s of slow motion, screen cracks and a fly-off before the banner.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-14T11:00:00.000Z';

/** A fixture night already checked in by tap, its reward already played. */
async function checkedInServer(streak: number) {
  const server = await startHabitServer({ now: TEN_PM, streak, checkedTonight: true, tonightSource: 'tap' });
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
  return server;
}

async function enterFight(page: Page) {
  await page.getByTestId('play-check-in').tap();
  await startRound(page);
  return page.getByTestId('fight-stage');
}

/** From the fight's ready screen: FIGHT, ROUND 1, FIGHT! and the bell. */
async function startRound(page: Page) {
  await expect(page.getByTestId('fight')).toHaveAttribute('data-step', 'ready');
  await page.getByTestId('fight-start').tap();
  const stage = page.getByTestId('fight-stage');
  await expect(stage).toHaveAttribute('data-state', 'intro');
  await runClock(page, 1400);
  await expect(stage).toHaveAttribute('data-ready', 'true');
}

/**
 * One finger's touch on the stage, as the pointer events an iPhone finger
 * sends. Playwright's touchscreen only taps, so a held pull is dispatched.
 */
async function touch(stage: Locator, type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) {
  await stage.evaluate(
    (el, { type, x, y }) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })),
    { type, x, y },
  );
}

async function layout(stage: Locator) {
  return stage.evaluate((el) => {
    const s = (el as HTMLElement).dataset;
    return { fx: +s.fistX!, fy: +s.fistY!, hx: +s.headX!, hy: +s.headY!, feet: +s.feetY!, pull: +s.maxPull! };
  });
}

/** Puts a finger on the fist and pulls it back by `px`, away from (tx, ty), leaving the finger down. */
async function pullFrom(stage: Locator, tx: number, ty: number, px: number) {
  const d = await layout(stage);
  const len = Math.hypot(tx - d.fx, ty - d.fy);
  const ux = (tx - d.fx) / len;
  const uy = (ty - d.fy) / len;
  await touch(stage, 'pointerdown', d.fx, d.fy);
  for (const k of [0.3, 0.6, 1]) await touch(stage, 'pointermove', d.fx - ux * px * k, d.fy - uy * px * k);
  return { x: d.fx - ux * px, y: d.fy - uy * px };
}

/** Pulls the fist straight back from the thug's head by more than the full pull and lets go. */
async function punchAtHead(stage: Locator) {
  const d = await layout(stage);
  const end = await pullFrom(stage, d.hx, d.hy, d.pull * 1.1);
  await touch(stage, 'pointerup', end.x, end.y);
}

/** Steps frame by frame until the punch lands, hit or miss, so the test sees the freeze's first frames. */
async function stepUntilLanded(page: Page, stage: Locator) {
  const before = Number(await stage.getAttribute('data-punches'));
  for (let i = 0; i < 20; i++) {
    await runClock(page, 16);
    if (Number(await stage.getAttribute('data-punches')) > before) return;
  }
  throw new Error('the punch never landed');
}

test('a hit holds the freeze and 4 impact frames, the fist locks and a pull does nothing until it is ready, and a full pull holds 6 frames in 500 ms', async ({ page }, info) => {
  test.setTimeout(150_000);
  const server = await checkedInServer(4);
  try {
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('play-check-in')).toBeEnabled();
    await page.getByTestId('play-check-in').tap();
    await expect(page.getByTestId('fight-best')).toHaveText('No K.O. yet');
    await expect(page.getByTestId('fight-power')).toHaveText('IGNITE POWER ×1.08');
    expect(await page.getByTestId('fight-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('slacker-ready.png') });
    await startRound(page);
    const stage = page.getByTestId('fight-stage');
    await expect(stage).toHaveAttribute('data-hp', '1200');
    await page.screenshot({ path: info.outputPath('slacker-fighting.png') });

    // A short pull, aimed at where he stands: low power, so the fist only reaches his legs.
    const d = await layout(stage);
    const end = await pullFrom(stage, d.hx, d.feet - 50, 45);
    await runClock(page, 32);
    // An iPhone 15 Pro is 393 points wide, so the full pull is 393 × 0.34 = 133.6 and 45 points is power 0.34.
    await expect(stage).toHaveAttribute('data-power', '0.34');
    await page.screenshot({ path: info.outputPath('slacker-pull-short.png') });
    await touch(stage, 'pointerup', end.x, end.y);
    await stepUntilLanded(page, stage);
    await expect(stage).toHaveAttribute('data-last', /^legs:/);
    expect(Number(await stage.getAttribute('data-hp'))).toBeLessThan(1200);
    // Contact: the Heavy hit's freeze and its first impact frame, and the fist is locked.
    await expect(stage).toHaveAttribute('data-impact-hit', 'heavy');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', /black|white|ink/);
    await expect(stage).toHaveAttribute('data-locked', '1');
    await expect(stage).toHaveAttribute('data-ready', 'false');
    await page.screenshot({ path: info.outputPath('slacker-impact-frame.png') });
    const bent = Number(await stage.getAttribute('data-distortion'));
    expect(bent).toBeGreaterThan(1);
    // The freeze holds world time for 320 ms through all four frames, then lets go into slow motion.
    await runClock(page, 160);
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await page.screenshot({ path: info.outputPath('slacker-impact-frame-3.png') });
    await runClock(page, 200);
    await expect(stage).toHaveAttribute('data-hitstop', '0');
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await expect(stage).toHaveAttribute('data-impact-frames', '4');
    await page.screenshot({ path: info.outputPath('slacker-hit-aftermath.png') });

    // While the fist recharges, a pull does nothing: no power, no punch.
    await runClock(page, 900);
    await expect(stage).toHaveAttribute('data-locked', '1');
    const punches = await stage.getAttribute('data-punches');
    const power = await stage.getAttribute('data-power');
    const charge = Number(await stage.getAttribute('data-charge'));
    expect(charge).toBeGreaterThan(0.3);
    expect(charge).toBeLessThan(0.8);
    await page.screenshot({ path: info.outputPath('slacker-recharging.png') });
    const d2 = await layout(stage);
    const end2 = await pullFrom(stage, d2.hx, d2.hy, d2.pull);
    await runClock(page, 32);
    await expect(stage).toHaveAttribute('data-power', power ?? '0');
    await touch(stage, 'pointerup', end2.x, end2.y);
    await runClock(page, 300);
    await expect(stage).toHaveAttribute('data-punches', punches!);

    // 2.5 s from the release the ring is full and the fist is ready again.
    await runClock(page, 1100);
    await expect(stage).toHaveAttribute('data-locked', '0');
    await expect(stage).toHaveAttribute('data-ready', 'true');
    expect(Number(await stage.getAttribute('data-distortion'))).toBeLessThan(0.1);

    // A full pull: the fist trembles at the edge of its power, then lands as a 6-frame hit in a 500 ms freeze.
    const d3 = await layout(stage);
    const end3 = await pullFrom(stage, d3.hx, d3.hy, d3.pull * 1.1);
    await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-power', '1.00');
    await page.screenshot({ path: info.outputPath('slacker-pull-full.png') });
    await touch(stage, 'pointerup', end3.x, end3.y);
    await runClock(page, 80);
    await page.screenshot({ path: info.outputPath('slacker-smear.png') });
    await stepUntilLanded(page, stage);
    await expect(stage).toHaveAttribute('data-last', /^head:/);
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await page.screenshot({ path: info.outputPath('slacker-max-frame-1.png') });
    await runClock(page, 250);
    await page.screenshot({ path: info.outputPath('slacker-max-frame-4.png') });
    await runClock(page, 200);
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-hitstop', '0');
    await expect(stage).toHaveAttribute('data-impact-frames', '10');
    await runClock(page, 150);
    await page.screenshot({ path: info.outputPath('slacker-max-aftermath.png') });
  } finally {
    await server.close();
  }
});

test('full pulls to the head K.O. in 4 at Transcend: the Finisher, slow motion, screen cracks, a fly-off and the K.O. banner; the best time is kept and REMATCH starts again', async ({ page }, info) => {
  test.setTimeout(240_000);
  // 365 nights: Transcend, the hardest-hitting tier.
  const server = await checkedInServer(365);
  try {
    await openAt(page, server.url, TEN_PM);
    const stage = await enterFight(page);

    for (let i = 0; i < 10 && (await stage.getAttribute('data-state')) === 'fighting'; i++) {
      await punchAtHead(stage);
      await stepUntilLanded(page, stage);
      if ((await stage.getAttribute('data-state')) === 'ko') break;
      await runClock(page, 2600);
      await expect(stage).toHaveAttribute('data-ready', 'true');
    }
    await expect(stage).toHaveAttribute('data-state', 'ko');
    await expect(stage).toHaveAttribute('data-hp', '0');
    await expect(stage).toHaveAttribute('data-hits', '4');
    await expect(stage).toHaveAttribute('data-impact-hit', 'finisher');
    const koMs = Number(await stage.getAttribute('data-ko-ms'));
    await page.screenshot({ path: info.outputPath('slacker-ko-frame.png') });

    // The Finisher's freeze, then 2 s of slow motion as he reels.
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-hitstop', '0');
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await page.screenshot({ path: info.outputPath('slacker-ko-slow-motion.png') });
    await runClock(page, 1800);
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await runClock(page, 400);
    await expect(stage).toHaveAttribute('data-slowmo', '0');
    await page.screenshot({ path: info.outputPath('slacker-ko-fly.png') });
    await runClock(page, 650);
    await page.screenshot({ path: info.outputPath('slacker-ko-twinkle.png') });
    await expect(stage).toHaveAttribute('data-state', 'ko');
    await runClock(page, 700);
    await page.screenshot({ path: info.outputPath('slacker-ko-banner.png') });
    await runClock(page, 1800);

    const result = page.getByTestId('fight-result');
    await expect(result).toHaveAttribute('data-outcome', 'ko');
    await expect(page.getByTestId('ko-time')).toHaveText(`K.O. in ${(koMs / 1000).toFixed(1)} s`);
    await expect(result).toContainText('NEW BEST!');
    expect(await page.evaluate(() => localStorage.getItem('habit.slacker.bestMs'))).toBe(String(Math.round(koMs)));
    await page.screenshot({ path: info.outputPath('slacker-result.png') });

    // Rematch starts a fresh round with the thug at full health.
    await page.getByTestId('fight-rematch').tap();
    await expect(page.getByTestId('fight-stage')).toHaveAttribute('data-state', 'intro');
    await expect(page.getByTestId('fight-stage')).toHaveAttribute('data-hp', '1200');

    // The best time stays on the phone after a reload.
    await page.reload();
    await expect(page.getByTestId('dashboard')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('play-check-in').tap();
    await expect(page.getByTestId('fight-best')).toHaveText(`Best K.O. ${(koMs / 1000).toFixed(1)} s`);
  } finally {
    await server.close();
  }
});
