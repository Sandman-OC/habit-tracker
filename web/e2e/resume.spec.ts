// Intent (HAT-20 plan, job applications piece): ticking job applications
// plays Résumé Strike: a paper shuriken flies in and stamps SENT; the tick
// that meets the week's quota adds WEEK CLEARED, and ticks past it show
// OPTIONAL EXTRA. Its activity, Résumé Shuriken against the Ghoster, plays by
// touch: flick up to throw; each application this week adds a gold shuriken
// that hits three times as hard; ten points of hits shred the Ghoster and it
// rises again. The captain chose clean hits: white sparks and paper, no blood.
import { expect, test, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const WED_9PM = '2026-12-16T10:00:00.000Z';
const RUN_MS = 2400;

/** A streak of 4 with tonight checked in, and some job applications ticked by tap with their rewards seen. */
async function jobsServer(earlier: number, tonight: number) {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
  const tick = () => server.service.markSeen(server.service.checkIn('tap', 'job-applications').checkin.id);
  server.setNow(WED_9PM);
  for (let i = 0; i < earlier; i++) tick();
  server.setNow(THU_10PM);
  for (let i = 0; i < tonight; i++) tick();
  return server;
}

test('Résumé Strike stamps SENT, WEEK CLEARED on the tick that meets the quota, and EXTRA past it', async ({ page }, info) => {
  test.slow();
  const server = await jobsServer(3, 0);
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('play-job-applications')).toHaveCount(0);
    const fx = page.getByTestId('effect');

    // 4 of 5: SENT, no WEEK CLEARED. Frames from the plan's timeline: the résumé, its flight, the impact frame, the stamp.
    await page.getByTestId('switch-job-applications').tap();
    await expect(fx).toHaveAttribute('data-effect', 'resume-strike');
    await expect(fx).toHaveAttribute('aria-label', 'Résumé Strike: SENT. 4 / 5 THIS WEEK. Tap to skip.');
    for (const at of [250, 700, 875, 1500]) {
      await runClock(page, at - Number(await fx.getAttribute('data-t')));
      await page.screenshot({ path: info.outputPath(`strike-sent-${at}.png`) });
    }
    await page.clock.fastForward(RUN_MS);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('hint-job-applications')).toHaveText('4 / 5 this week · 1 tonight');
    await expect(page.getByTestId('play-job-applications')).toBeVisible();

    // 5 of 5 meets the quota: SENT and WEEK CLEARED.
    await page.getByTestId('switch-job-applications').tap();
    await expect(fx).toHaveAttribute('aria-label', 'Résumé Strike: SENT. QUOTA MET · 5 / 5 THIS WEEK. WEEK CLEARED. Tap to skip.');
    await runClock(page, 1500);
    await page.screenshot({ path: info.outputPath('strike-week-cleared.png') });
    await page.clock.fastForward(RUN_MS);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('badge-job-applications')).toHaveText('OPTIONAL EXTRA');

    // 6 of 5 is an optional extra: the stamp says EXTRA and the line OPTIONAL EXTRA, with no second WEEK CLEARED.
    await page.getByTestId('switch-job-applications').tap();
    await expect(fx).toHaveAttribute('aria-label', 'Résumé Strike: EXTRA. OPTIONAL EXTRA · 6 / 5 THIS WEEK. Tap to skip.');
    await runClock(page, 1500);
    await page.screenshot({ path: info.outputPath('strike-extra.png') });

    // A tap skips it.
    await page.mouse.click(200, 300);
    await expect(fx).toHaveCount(0);
    const jobs = await (await page.request.get(`${server.url}/api/history?habit=job-applications`)).json();
    expect(jobs.checkins.map((c: { extra: boolean }) => c.extra)).toEqual([false, false, false, false, false, true]);

    // Every application this week, the extra included, is one gold shuriken in the activity.
    await page.getByTestId('play-job-applications').tap();
    await expect(page.getByTestId('shuriken-stage')).toHaveAttribute('data-gold', '6');
  } finally {
    await server.close();
  }
});

/** Waits, frame by frame, until the Ghoster is solid and will stay solid for a throw's flight. */
async function waitSolid(page: Page) {
  const stage = page.getByTestId('shuriken-stage');
  for (let i = 0; i < 200; i++) {
    const s = await stage.evaluate((el) => ({ ...(el as HTMLElement).dataset }));
    if (s.state === 'alive' && s.phasing === '0' && Number(s.phaseIn) > 0.8 && s.flying === '0') return s;
    await runClock(page, 50);
  }
  throw new Error('the Ghoster never stood still to be hit');
}

/** Steps frames until the shuriken in flight is gone, hit or miss. */
async function stepUntilLanded(page: Page) {
  const stage = page.getByTestId('shuriken-stage');
  for (let i = 0; i < 60; i++) {
    await runClock(page, 16);
    if ((await stage.getAttribute('data-flying')) === '0') return;
  }
  throw new Error('the shuriken never landed');
}

test('Résumé Shuriken plays by touch: a gold shuriken hits three times as hard as a plain one, ten points shred the Ghoster and it rises again', async ({ page }, info) => {
  test.slow();
  // One application this week, tonight's: the activity is unlocked with 1 gold shuriken.
  const server = await jobsServer(0, 1);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-job-applications').tap();
    const stage = page.getByTestId('shuriken-stage');
    await expect(page.getByTestId('activity')).toHaveAttribute('data-activity', 'resume-shuriken');
    await expect(stage).toHaveAttribute('data-hp', '10');
    await expect(stage).toHaveAttribute('data-gold', '1');
    await runClock(page, 100);
    await page.screenshot({ path: info.outputPath('shuriken-start.png') });
    const H = page.viewportSize()!.height;

    // A touch tap under the Ghoster throws straight up. The first throw is the gold one: 3 damage and an impact frame.
    let s = await waitSolid(page);
    await page.touchscreen.tap(Number(s.ghosterX), H * 0.8);
    await stepUntilLanded(page);
    await expect(stage).toHaveAttribute('data-hp', '7');
    await expect(stage).toHaveAttribute('data-gold', '0');
    await expect(stage).not.toHaveAttribute('data-impact-frames', '0');
    await page.screenshot({ path: info.outputPath('shuriken-gold-hit.png') });

    // An aimed flick: from off to the side, a quick drag up and across towards the Ghoster. Plain now: 1 damage, no impact frame.
    await runClock(page, 200);
    const goldFrames = await stage.getAttribute('data-impact-frames');
    s = await waitSolid(page);
    const fromX = Number(s.ghosterX) + 60;
    const fromY = H * 0.85;
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await runClock(page, 40);
    await page.mouse.move(fromX - 15, fromY - (fromY - Number(s.ghosterY)) * 0.25);
    await page.mouse.up();
    await stepUntilLanded(page);
    await expect(stage).toHaveAttribute('data-hp', '6');
    await expect(stage).toHaveAttribute('data-impact-frames', goldFrames!);
    await page.screenshot({ path: info.outputPath('shuriken-plain-hit.png') });

    // Six more plain hits make ten points: the Ghoster shreds into paper.
    for (let i = 0; i < 6; i++) {
      s = await waitSolid(page);
      await page.touchscreen.tap(Number(s.ghosterX), H * 0.8);
      await stepUntilLanded(page);
    }
    await expect(stage).toHaveAttribute('data-state', 'shredded');
    await expect(stage).toHaveAttribute('data-shreds', '1');
    await expect(stage).toHaveAttribute('data-hits', '8');
    await runClock(page, 150);
    await page.screenshot({ path: info.outputPath('shuriken-shredded.png') });

    // It rises again with full health and its gold shuriken back.
    await runClock(page, 2600);
    await expect(stage).toHaveAttribute('data-state', 'rising');
    await expect(stage).toHaveAttribute('data-hp', '10');
    await expect(stage).toHaveAttribute('data-gold', '1');
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-state', 'alive');

    await page.getByTestId('activity-close').tap();
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
