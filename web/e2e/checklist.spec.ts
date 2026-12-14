// Intent (HAT-20 plan, checklist piece, and the captain's words): tonight's
// card is a checklist of the habits, each a real iOS switch; since HAT-41 the
// captain's nine ("These are the habits I thought I sent to you! Please adjust
// accordingly!") beside the evening check-in and job applications, under a
// DAILY n / 6 heading and a THIS WEEK heading. Daily rows
// tick once a night; weekly rows show "N / T this week" and, once the quota
// is met, stay tappable with a dashed border and an OPTIONAL EXTRA badge, the
// tick saved as an extra. "I want the option to uncheck an incorrectly checked
// habit, preferably by clicking the check box again. It can repeat the
// animation/sounds etc as well when checked again. Obviously not skewing the
// data": tapping a ticked switch takes back tonight's last tick and removes
// its row; rows where a tap adds another tick get a separate minus. A habit
// without its own effect yet plays a burst in its colour and shows no Play
// button, while water plays its own Tidal Burst and unlocks Tidal Cannon,
// 30 minutes walking plays its own Stride Dash and unlocks Couch Escape,
// gym plays its own Iron Drop, friends plays its own Squad Up and unlocks
// Tag Team, sleep plays its own Full Recharge and unlocks Lights Out,
// clean spaces plays its own Sparkle Sweep and unlocks Scrub Down, and eat
// within diet plays its own Clean Plate and unlocks Craving Cutter; ticking
// all six daily habits plays FULL CLEAR.
import { expect, test, type Page } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

// Thursday 17 December 2026, 10 PM Sydney summer time: the week began Monday.
const THU_10PM = '2026-12-17T11:00:00.000Z';
const MON_9PM = '2026-12-14T10:00:00.000Z';
const TUE_9PM = '2026-12-15T10:00:00.000Z';
const WED_9PM = '2026-12-16T10:00:00.000Z';

const BURST_RUN_MS = 1400;
const TIDAL_RUN_MS = 2200;
const IRON_DROP_RUN_MS = 2200;
const SEAL_SLAM_RUN_MS = 2600;
const RESUME_STRIKE_RUN_MS = 2400;
const SQUAD_UP_RUN_MS = 2200;
const FULL_RECHARGE_RUN_MS = 2100;
const STRIDE_DASH_RUN_MS = 2200;
const SPARKLE_SWEEP_RUN_MS = 2100;
const CLEAN_PLATE_RUN_MS = 2200;
/** How long to run each effect past its end, by its data-effect name. */
const RUN_MS: Record<string, number> = {
  burst: BURST_RUN_MS,
  'tidal-burst': TIDAL_RUN_MS,
  'seal-slam': SEAL_SLAM_RUN_MS,
  'resume-strike': RESUME_STRIKE_RUN_MS,
  'iron-drop': IRON_DROP_RUN_MS,
  'squad-up': SQUAD_UP_RUN_MS,
  'full-recharge': FULL_RECHARGE_RUN_MS,
  'stride-dash': STRIDE_DASH_RUN_MS,
  'sparkle-sweep': SPARKLE_SWEEP_RUN_MS,
  'clean-plate': CLEAN_PLATE_RUN_MS,
};
const FULL_CLEAR_RUN_MS = 2500;

/**
 * A streak of 4 with tonight open. Earlier this week: gym on Monday and
 * Tuesday (its quota of 2 met), food prep on Monday and three job
 * applications on Wednesday, all by tap with their rewards seen.
 */
async function weekServer() {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: false });
  const tickAt = (at: string, habit: string) => {
    server.setNow(at);
    server.service.markSeen(server.service.checkIn('tap', habit).checkin.id);
  };
  tickAt(MON_9PM, 'gym');
  tickAt(MON_9PM, 'food-prep');
  tickAt(TUE_9PM, 'gym');
  for (let i = 0; i < 3; i++) tickAt(WED_9PM, 'job-applications');
  server.setNow(THU_10PM);
  return server;
}

async function habit(page: Page, url: string, id: string) {
  const today = await (await page.request.get(`${url}/api/today`)).json();
  return today.habits.find((h: { id: string }) => h.id === id);
}

/**
 * Taps a row's switch, sees its effect start, and jumps the clock past its
 * end. Jumping fires one frame instead of stepping every frame, which keeps
 * a run of many ticks quick in WebKit's software renderer; the frames
 * themselves are stepped where a test takes a picture.
 */
async function tickAndPlay(page: Page, id: string, effect: keyof typeof RUN_MS) {
  await page.getByTestId(`switch-${id}`).tap();
  const fx = page.getByTestId('effect');
  if (effect === 'seal-slam') await expect(fx).toHaveAttribute('data-tier', /.+/);
  else await expect(fx).toHaveAttribute('data-effect', effect);
  await page.clock.fastForward(RUN_MS[effect]!);
  await expect(fx).toHaveCount(0);
}

const DAILY = ['check-in', 'diet', 'water', 'walk', 'softdev', 'sleep'];
const WEEKLY = ['food-prep', 'gym', 'friends', 'clean', 'job-applications'];
/** The two habits whose own effect and activity are still to be built: a colour burst, and no Play. */
const BURST_ONLY = ['softdev', 'food-prep'];

test('every row ticks: six daily habits play FULL CLEAR, new habits burst with no Play, a met gym quota takes an optional extra, job applications count each tap', async ({ page }, info) => {
  test.slow();
  const server = await weekServer();
  try {
    await openAt(page, server.url, THU_10PM);
    await expect(page.locator('[data-testid^="row-"]')).toHaveCount(11);
    const rowIds = (group: string) =>
      page.getByTestId(`rows-${group}`).locator('[data-testid^="row-"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice(4)));
    expect(await rowIds('daily')).toEqual(DAILY);
    expect(await rowIds('weekly')).toEqual(WEEKLY);
    await expect(page.getByTestId('group-daily')).toHaveText('DAILY0 / 6');
    await expect(page.getByTestId('group-weekly')).toHaveText('THIS WEEK1 / 5 MET');
    for (const id of [...DAILY, ...WEEKLY]) {
      const sw = page.getByTestId(`switch-${id}`);
      expect(await sw.evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual(['INPUT', 'checkbox', true]);
      await expect(sw).not.toBeChecked();
      await expect(page.getByTestId(`play-${id}`)).toHaveCount(0);
    }
    await expect(page.getByTestId('daily-count')).toHaveText('0 / 6');
    await expect(page.getByTestId('hint-food-prep')).toHaveText('1 / 2 this week');
    await expect(page.getByTestId('hint-friends')).toHaveText('0 / 1 this week');
    await expect(page.getByTestId('hint-gym')).toHaveText('2 / 2 this week');
    await expect(page.getByTestId('badge-gym')).toHaveText('OPTIONAL EXTRA');
    await expect(page.getByTestId('row-gym')).toHaveClass(/extra/);
    await expect(page.getByTestId('hint-job-applications')).toHaveText('3 / 5 this week');
    await expect(page.getByTestId('badge-job-applications')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('checklist-start.png'), fullPage: true });

    // The check-in keeps its seal slam, and its Play opens Strike the Slacker.
    await page.getByTestId('row-check-in').getByText('Evening check-in').tap();
    await expect(page.getByTestId('effect')).toHaveAttribute('data-night', '5');
    await page.clock.fastForward(SEAL_SLAM_RUN_MS);
    await expect(page.getByTestId('effect')).toHaveCount(0);
    await expect(page.getByTestId('streak-number')).toHaveText('5');
    await expect(page.getByTestId('switch-check-in')).toBeChecked();
    await expect(page.getByTestId('play-check-in')).toBeVisible();

    // Water, diet and walking play their own effects; softdev, without one of its own yet, plays a burst.
    await tickAndPlay(page, 'water', 'tidal-burst');
    await tickAndPlay(page, 'diet', 'clean-plate');
    await tickAndPlay(page, 'walk', 'stride-dash');
    await page.getByTestId('switch-softdev').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'burst');
    await runClock(page, 500);
    await page.screenshot({ path: info.outputPath('burst-softdev.png') });
    await page.clock.fastForward(BURST_RUN_MS - 500);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('daily-count')).toHaveText('5 / 6');

    // The sixth daily habit, sleep, plays its own Full Recharge, then FULL CLEAR.
    await page.getByTestId('switch-sleep').tap();
    await expect(fx).toHaveAttribute('data-effect', 'full-recharge');
    await page.clock.fastForward(FULL_RECHARGE_RUN_MS);
    await expect(fx).toHaveAttribute('data-effect', 'full-clear');
    await runClock(page, 1000);
    await page.screenshot({ path: info.outputPath('full-clear.png') });
    await page.clock.fastForward(FULL_CLEAR_RUN_MS - 1000);
    await expect(fx).toHaveCount(0);
    await expect(page.getByTestId('daily-count')).toHaveText('6 / 6');
    for (const id of DAILY) await expect(page.getByTestId(`switch-${id}`)).toBeChecked();
    await expect(page.getByTestId('play-water')).toBeVisible();
    await expect(page.getByTestId('play-walk')).toBeVisible();
    await expect(page.getByTestId('play-sleep')).toBeVisible();
    await expect(page.getByTestId('play-diet')).toBeVisible();

    // The new weekly habits: food prep meets 2, friends and clean spaces meet 1; clean spaces sweeps and unlocks Scrub Down.
    await tickAndPlay(page, 'food-prep', 'burst');
    await tickAndPlay(page, 'friends', 'squad-up');
    await tickAndPlay(page, 'clean', 'sparkle-sweep');
    await expect(page.getByTestId('play-clean')).toBeVisible();
    for (const id of ['food-prep', 'friends', 'clean']) {
      await expect(page.getByTestId(`switch-${id}`)).toBeChecked();
      await expect(page.getByTestId(`badge-${id}`)).toHaveText('QUOTA MET');
    }
    await expect(page.getByTestId('hint-food-prep')).toHaveText('2 / 2 this week');
    await expect(page.getByTestId('weekly-count')).toHaveText('4 / 5 MET');
    for (const id of BURST_ONLY) await expect(page.getByTestId(`play-${id}`)).toHaveCount(0);
    await expect(page.getByTestId('play-friends')).toBeVisible();

    // Gym past its quota: the tick plays and is saved as an extra.
    await page.getByTestId('switch-gym').tap();
    await expect(fx).toHaveAttribute('data-effect', 'iron-drop');
    await expect(fx).toHaveAttribute('aria-label', /OPTIONAL EXTRA · 3 \/ 2 THIS WEEK/);
    await page.clock.fastForward(IRON_DROP_RUN_MS);
    await expect(page.getByTestId('switch-gym')).toBeChecked();
    await expect(page.getByTestId('hint-gym')).toHaveText('3 / 2 this week · +1 extra');
    await expect(page.getByTestId('badge-gym')).toHaveText('QUOTA MET');
    const gymHistory = await (await page.request.get(`${server.url}/api/history?habit=gym`)).json();
    expect(gymHistory.checkins.map((c: { extra: boolean }) => c.extra)).toEqual([false, false, true]);

    // Job applications: every tap adds one, so the switch stays on and a minus appears.
    await tickAndPlay(page, 'job-applications', 'resume-strike');
    await expect(page.getByTestId('switch-job-applications')).toBeChecked();
    await expect(page.getByTestId('minus-job-applications')).toBeVisible();
    await page.getByTestId('switch-job-applications').tap();
    await expect(fx).toHaveAttribute('aria-label', /QUOTA MET · 5 \/ 5 THIS WEEK/);
    await page.clock.fastForward(RESUME_STRIKE_RUN_MS);
    await expect(page.getByTestId('hint-job-applications')).toHaveText('5 / 5 this week · 2 tonight');
    await expect(page.getByTestId('badge-job-applications')).toHaveText('OPTIONAL EXTRA');
    await expect(page.getByTestId('row-job-applications')).toHaveClass(/extra/);
    await expect(page.getByTestId('switch-job-applications')).toBeEnabled();
    await expect(page.getByTestId('weekly-count')).toHaveText('5 / 5 MET');
    await page.screenshot({ path: info.outputPath('checklist-all-ticked.png'), fullPage: true });

    const today = await (await page.request.get(`${server.url}/api/today`)).json();
    expect(today.habits.map((h: { id: string; tonight: number }) => [h.id, h.tonight])).toEqual([
      ['check-in', 1],
      ['diet', 1],
      ['water', 1],
      ['walk', 1],
      ['softdev', 1],
      ['sleep', 1],
      ['food-prep', 1],
      ['gym', 1],
      ['friends', 1],
      ['clean', 1],
      ['job-applications', 2],
    ]);
    expect(today.celebrations).toEqual([]);
  } finally {
    await server.close();
  }
});

test('tapping a ticked switch takes the tick back without a trace, and ticking again replays the effect; the minus takes back one application', async ({ page }, info) => {
  const server = await weekServer();
  try {
    await openAt(page, server.url, THU_10PM);
    await tickAndPlay(page, 'water', 'tidal-burst');
    await expect(page.getByTestId('switch-water')).toBeChecked();

    await page.getByTestId('switch-water').tap();
    await expect(page.getByTestId('switch-water')).not.toBeChecked();
    await expect(page.getByTestId('effect')).toHaveCount(0);
    expect(await habit(page, server.url, 'water')).toMatchObject({ tonight: 0, met: false, lastTickId: null });
    const waterHistory = await (await page.request.get(`${server.url}/api/history?habit=water`)).json();
    expect(waterHistory.total).toBe(0);
    await expect(page.getByTestId('switch-water')).toBeEnabled();
    await page.screenshot({ path: info.outputPath('water-taken-back.png'), fullPage: true });

    await tickAndPlay(page, 'water', 'tidal-burst');
    await expect(page.getByTestId('switch-water')).toBeChecked();
    expect(await habit(page, server.url, 'water')).toMatchObject({ tonight: 1, met: true });

    // A new habit takes back the same way, and the daily count follows.
    await tickAndPlay(page, 'sleep', 'full-recharge');
    await expect(page.getByTestId('daily-count')).toHaveText('2 / 6');
    await page.getByTestId('switch-sleep').tap();
    await expect(page.getByTestId('switch-sleep')).not.toBeChecked();
    await expect(page.getByTestId('daily-count')).toHaveText('1 / 6');
    const sleepHistory = await (await page.request.get(`${server.url}/api/history?habit=sleep`)).json();
    expect(sleepHistory.total).toBe(0);

    // Gym, once a night: the switch takes it back too, and the extra goes with it.
    await tickAndPlay(page, 'gym', 'iron-drop');
    await page.getByTestId('switch-gym').tap();
    await expect(page.getByTestId('switch-gym')).not.toBeChecked();
    await expect(page.getByTestId('badge-gym')).toHaveText('OPTIONAL EXTRA');
    expect(await habit(page, server.url, 'gym')).toMatchObject({ tonight: 0, week: 2, extras: 0 });

    // Job applications: the switch only adds, so the minus takes back tonight's last one.
    await tickAndPlay(page, 'job-applications', 'resume-strike');
    await tickAndPlay(page, 'job-applications', 'resume-strike');
    await expect(page.getByTestId('hint-job-applications')).toHaveText('5 / 5 this week · 2 tonight');
    await page.getByTestId('minus-job-applications').tap();
    await expect(page.getByTestId('hint-job-applications')).toHaveText('4 / 5 this week · 1 tonight');
    await expect(page.getByTestId('effect')).toHaveCount(0);
    await page.getByTestId('minus-job-applications').tap();
    await expect(page.getByTestId('hint-job-applications')).toHaveText('3 / 5 this week');
    await expect(page.getByTestId('minus-job-applications')).toHaveCount(0);
    await expect(page.getByTestId('switch-job-applications')).not.toBeChecked();
    const jobs = await (await page.request.get(`${server.url}/api/history?habit=job-applications`)).json();
    expect(jobs.total).toBe(3);

    // The evening check-in taken back loses tonight from the streak, and comes back on a retick.
    await tickAndPlay(page, 'check-in', 'seal-slam');
    await expect(page.getByTestId('streak-number')).toHaveText('5');
    await page.getByTestId('switch-check-in').tap();
    await expect(page.getByTestId('streak-number')).toHaveText('4');
    await expect(page.getByTestId('play-check-in')).toHaveCount(0);
    await tickAndPlay(page, 'check-in', 'seal-slam');
    await expect(page.getByTestId('streak-number')).toHaveText('5');
  } finally {
    await server.close();
  }
});

test('Play on the check-in row opens Strike the Slacker without touching the switch', async ({ page }) => {
  const server = await startHabitServer({ now: THU_10PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, THU_10PM);
    await expect(page.getByTestId('switch-check-in')).toBeChecked();
    await page.getByTestId('play-check-in').tap();
    await expect(page.getByTestId('fight')).toHaveAttribute('data-step', 'ready');
    expect(await habit(page, server.url, 'check-in')).toMatchObject({ tonight: 1 });
  } finally {
    await server.close();
  }
});
