// Intent (approved plan, Strike the Slacker): unlocked by tonight's check-in
// and replayable all night; drag back from the fist and release to punch,
// drag length setting power and angle setting aim; each hit holds a hit-stop,
// flashes a black-and-white impact frame and bends the thug's body, which
// springs back; damage grows with the streak tier; a KO plays the slow-motion
// finisher and K.O. banner, and the best KO time is kept on the phone.
import { expect, test, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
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
  await expect(page.getByTestId('fight')).toHaveAttribute('data-step', 'ready');
  await page.getByTestId('fight-start').tap();
  const stage = page.getByTestId('fight-stage');
  await expect(stage).toHaveAttribute('data-state', 'intro');
  await runClock(page, 1400);
  await expect(stage).toHaveAttribute('data-ready', 'true');
  return stage;
}

/** Pulls the fist straight back from the thug's head by the full pull and lets go. */
async function punchAtHead(page: Page, pullFraction = 1.1) {
  const d = await page.getByTestId('fight-stage').evaluate((el) => {
    const s = (el as HTMLElement).dataset;
    return { fx: +s.fistX!, fy: +s.fistY!, hx: +s.headX!, hy: +s.headY!, pull: +s.maxPull! };
  });
  const len = Math.hypot(d.hx - d.fx, d.hy - d.fy);
  const ux = (d.hx - d.fx) / len;
  const uy = (d.hy - d.fy) / len;
  const pull = d.pull * pullFraction;
  await page.mouse.move(d.fx, d.fy);
  await page.mouse.down();
  for (const k of [0.3, 0.6, 1]) await page.mouse.move(d.fx - ux * pull * k, d.fy - uy * pull * k);
  await page.mouse.up();
}

/** Steps frame by frame until the punch lands, hit or miss, so the test sees the hit-stop's first frames. */
async function stepUntilLanded(page: Page) {
  const stage = page.getByTestId('fight-stage');
  const before = Number(await stage.getAttribute('data-punches'));
  for (let i = 0; i < 20; i++) {
    await runClock(page, 16);
    if (Number(await stage.getAttribute('data-punches')) > before) return;
  }
  throw new Error('the punch never landed');
}

test('a full pull at the head lands a hit: hit-stop, impact frame, damage, and a body that bends and springs back', async ({ page }, info) => {
  test.setTimeout(120_000);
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
    await page.getByTestId('fight-start').tap();
    const stage = page.getByTestId('fight-stage');
    await runClock(page, 1400);
    await expect(stage).toHaveAttribute('data-ready', 'true');
    await expect(stage).toHaveAttribute('data-hp', '1200');
    await page.screenshot({ path: info.outputPath('slacker-fighting.png') });

    // A short pull, aimed at where he stands: low power, so the fist only reaches his legs.
    const d = await stage.evaluate((el) => {
      const s = (el as HTMLElement).dataset;
      return { fx: +s.fistX!, fy: +s.fistY!, hx: +s.headX!, feet: +s.feetY! };
    });
    const len = Math.hypot(d.hx - d.fx, d.feet - 50 - d.fy);
    await page.mouse.move(d.fx, d.fy);
    await page.mouse.down();
    await page.mouse.move(d.fx - ((d.hx - d.fx) / len) * 45, d.fy - ((d.feet - 50 - d.fy) / len) * 45);
    await runClock(page, 32);
    // An iPhone 15 Pro is 393 points wide, so the full pull is 393 × 0.34 = 133.6 and 45 points is power 0.34.
    await expect(stage).toHaveAttribute('data-power', '0.34');
    await page.mouse.up();
    await stepUntilLanded(page);
    // 42 × (0.25 + 0.75 × 0.337²) × 0.6 legs × 1.08 tier = 9.1, rounded to 9.
    await expect(stage).toHaveAttribute('data-last', 'legs:9');
    await expect(stage).toHaveAttribute('data-hp', '1191');
    await runClock(page, 1600); // let the combo window close
    await expect(stage).toHaveAttribute('data-ready', 'true');

    await punchAtHead(page);
    await stepUntilLanded(page);
    // Ignite (level 2) full-power head hit, first of a combo: 42 × 1.4 head × 1.08 tier = 63.5, rounded to 64.
    await expect(stage).toHaveAttribute('data-last', 'head:64');
    await expect(stage).toHaveAttribute('data-hp', String(1191 - 64));
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', /white|black/);
    await page.screenshot({ path: info.outputPath('slacker-impact-frame.png') });
    const bent = Number(await stage.getAttribute('data-distortion'));
    expect(bent).toBeGreaterThan(1);

    // A full pull is a MAX hit: three frames of impact frame, then the pose holds until 130 ms.
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await expect(stage).toHaveAttribute('data-impact', '');
    await page.screenshot({ path: info.outputPath('slacker-hit-distortion.png') });
    await runClock(page, 100);
    await expect(stage).toHaveAttribute('data-hitstop', '0');
    // The legs hit drew two impact frames and the MAX hit three.
    const frames = Number(await stage.getAttribute('data-impact-frames'));
    expect(frames).toBe(5);

    await runClock(page, 1500);
    expect(Number(await stage.getAttribute('data-distortion'))).toBeLessThan(0.05);
    await page.screenshot({ path: info.outputPath('slacker-recovered.png') });
  } finally {
    await server.close();
  }
});

test('a KO plays the slow-motion finisher and K.O. banner, keeps the best time, and allows a rematch', async ({ page }, info) => {
  test.setTimeout(240_000);
  // 365 nights: Transcend, the hardest-hitting tier.
  const server = await checkedInServer(365);
  try {
    await openAt(page, server.url, TEN_PM);
    const stage = await enterFight(page);

    for (let i = 0; i < 30 && (await stage.getAttribute('data-state')) === 'fighting'; i++) {
      await punchAtHead(page);
      await stepUntilLanded(page);
      if ((await stage.getAttribute('data-state')) === 'ko') break;
      await runClock(page, 300);
      await expect(stage).toHaveAttribute('data-ready', 'true');
    }
    await expect(stage).toHaveAttribute('data-state', 'ko');
    await expect(stage).toHaveAttribute('data-hp', '0');
    const koMs = Number(await stage.getAttribute('data-ko-ms'));

    // Slow motion: half a second of page time moves the fight only a fraction of that.
    await runClock(page, 700);
    await page.screenshot({ path: info.outputPath('slacker-ko-slow-motion.png') });
    await expect(stage).toHaveAttribute('data-state', 'ko');
    await runClock(page, 1450);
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
