// Intent (the checklist plan, job applications piece): ticking job applications
// plays Résumé Strike: a paper shuriken flies in and stamps SENT; the tick
// that meets the week's quota adds WEEK CLEARED, and ticks past it show
// OPTIONAL EXTRA. The owner chose clean hits: white sparks and paper, no blood.
// Intent (the second-round games plan, part 9), the owner's words for Résumé Shuriken:
// "Remove the gold shurikens, have the shuriken stay in the centre, like when
// you throw pokeballs in pokemon go, allow clicking and spinning the shuriken
// to make it rotate and curve. One shuriken throw at a time obviously. People
// should be able to obtain max speed of the shuriken and throw. Have the speed
// be visually indicated by colours, to reflect the tier of spin. Make the
// effects more dramatic for both an increased spin speed as well as hitting
// the target with the increased spin speed. [...] Keep the initial enemy
// (ghost employer) and the messaging "ghosting back" the same."
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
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
    const jobs = await (await server.app.request(`/api/history?habit=job-applications`)).json();
    expect(jobs.checkins.map((c: { extra: boolean }) => c.extra)).toEqual([false, false, false, false, false, true]);

    // The activity opens with one plain shuriken in hand and no gold, however many applications this week.
    await page.getByTestId('play-job-applications').tap();
    const stage = page.getByTestId('shuriken-stage');
    await expect(stage).toHaveAttribute('data-ready', '1');
    await expect(stage).toHaveAttribute('data-hp', '12');
    await expect(stage).not.toHaveAttribute('data-gold');
  } finally {
    await server.close();
  }
});


type Stage = Record<string, string | undefined>;
const read = (stage: Locator) => stage.evaluate((el) => ({ ...(el as HTMLElement).dataset }) as Stage);

/** Where the shuriken in hand rests: the bottom centre, as the game places it. */
function restOf(page: Page) {
  const { width, height } = page.viewportSize()!;
  return { x: width / 2, y: height * 0.8, u: Math.min(width / 360, height / 700) };
}

/**
 * One finger circling the shuriken `turns` whole times, clockwise (1) or
 * anticlockwise (-1), starting and ending straight below it, as touch pointer
 * events: Playwright's touchscreen only taps. `down` puts the finger down
 * first; the finger stays down afterwards, so the spin holds. Whole turns end
 * where the next circle starts, so a following circle sweeps no stray angle.
 */
async function circle(page: Page, stage: Locator, turns: number, dir: 1 | -1, down: boolean) {
  const rest = restOf(page);
  const r = 70 * rest.u;
  const steps = Math.round(turns * 24);
  const pts = Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI / 2 + dir * (i / 24) * Math.PI * 2;
    return { x: rest.x + Math.cos(a) * r, y: rest.y + Math.sin(a) * r };
  });
  await stage.evaluate(
    (el, { pts, down }) => {
      const send = (type: string, p: { x: number; y: number }) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
      if (down) send('pointerdown', pts[0]!);
      for (const p of pts.slice(1)) send('pointermove', p);
    },
    { pts, down },
  );
}

/** Sends one touch pointer event for the circling finger at (x, y). */
async function finger(stage: Locator, type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) {
  await stage.evaluate(
    (el, { type, x, y }) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })),
    { type, x, y },
  );
}

/**
 * Steps the clock until a straight-up throw made `leadMs` from now would meet
 * the Ghoster: it must be solid for the whole flight and, by its own drift,
 * be where the game says the spinning shuriken will cross its height.
 */
async function waitAligned(page: Page, stage: Locator, leadMs: number) {
  let a = await read(stage);
  let step = 16;
  for (let i = 0; i < 600; i++) {
    await runClock(page, step);
    const b = await read(stage);
    const arrive = leadMs + Number(b.aimMs);
    const v = (Number(b.ghosterX) - Number(a.ghosterX)) / step;
    const there = Number(b.ghosterX) + v * arrive;
    const solid = b.state === 'alive' && b.phasing === '0' && Number(b.phaseIn) * 1000 > arrive + 200;
    const off = Math.abs(there - Number(b.aimX));
    if (solid && b.flying === '0' && off < 10) return b;
    // Far off, take bigger steps; near, frame by frame, so the moment is not stepped over.
    step = off > 40 ? 96 : 16;
    a = b;
  }
  throw new Error('the Ghoster never lined up with the throw');
}

/** Steps frames until the shuriken in flight has hit or gone, and the next one rests in hand. */
async function stepUntilLanded(page: Page, stage: Locator) {
  for (let i = 0; i < 80; i++) {
    await runClock(page, 16);
    if ((await stage.getAttribute('data-flying')) === '0') {
      // The impact kit writes its state at the start of a frame: one more shows the hit's.
      await runClock(page, 16);
      return;
    }
  }
  throw new Error('the shuriken never landed');
}

test('Résumé Shuriken by touch: circling spins it up through the colours to MAX, MAX hits with the Finisher, spin curves the throw, and twelve health shreds the Ghoster', async ({ page }, info) => {
  // Three Ghoster lineups by touch, each stepped frame by frame, take minutes in WebKit on a busy PC.
  test.setTimeout(360_000);
  const server = await jobsServer(0, 1);
  try {
    await openAt(page, server.url, THU_10PM);
    await page.getByTestId('play-job-applications').tap();
    const stage = page.getByTestId('shuriken-stage');
    await expect(page.getByTestId('activity')).toHaveAttribute('data-activity', 'resume-shuriken');
    await expect(page.getByText('vs the Ghoster. Circle to spin, flick up to throw.')).toBeVisible();
    await expect(stage).toHaveAttribute('data-hp', '12');
    await expect(stage).toHaveAttribute('data-ready', '1');
    await expect(stage).toHaveAttribute('data-tier', 'none');
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('shuriken-start.png') });
    const rest = restOf(page);

    // ---- Spin-up: each full circle adds 1.5 turns a second; the colour climbs white, SPIN, FAST, BLAZING, MAX. ----
    await circle(page, stage, 1, 1, true);
    await runClock(page, 80);
    await expect(stage).toHaveAttribute('data-tier', 'spin');
    await expect(stage).toHaveAttribute('data-word', 'SPIN!');
    await page.screenshot({ path: info.outputPath('spin-1-spin.png') });
    await circle(page, stage, 1, 1, false);
    await runClock(page, 80);
    await expect(stage).toHaveAttribute('data-tier', 'fast');
    await expect(stage).toHaveAttribute('data-word', 'FAST!');
    await page.screenshot({ path: info.outputPath('spin-2-fast.png') });
    await circle(page, stage, 2, 1, false);
    await runClock(page, 80);
    await expect(stage).toHaveAttribute('data-tier', 'blazing');
    await expect(stage).toHaveAttribute('data-word', 'BLAZING!');
    await page.screenshot({ path: info.outputPath('spin-3-blazing.png') });
    await circle(page, stage, 2, 1, false);
    await runClock(page, 80);
    await expect(stage).toHaveAttribute('data-tier', 'max');
    await expect(stage).toHaveAttribute('data-spin', '8.00');
    await expect(stage).toHaveAttribute('data-word', 'MAX!');
    await page.screenshot({ path: info.outputPath('spin-4-max.png') });
    // More circling holds it at 8; a finger held on it keeps the spin.
    await circle(page, stage, 1, 1, false);
    await runClock(page, 500);
    await expect(stage).toHaveAttribute('data-spin', '8.00');

    // Lifting without a flick throws nothing: it keeps spinning and loses 1 turn a second each second.
    await finger(stage, 'pointerup', rest.x, rest.y + 70 * rest.u);
    await runClock(page, 1000);
    await expect(stage).toHaveAttribute('data-throws', '0');
    const drained = Number(await stage.getAttribute('data-spin'));
    expect(drained).toBeGreaterThan(6.9);
    expect(drained).toBeLessThan(7.1);
    await expect(stage).toHaveAttribute('data-tier', 'blazing');

    // ---- The MAX throw: back up to 8, then a flick straight up from below it when the Ghoster lines up. ----
    await circle(page, stage, 1, 1, true);
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-tier', 'max');
    await waitAligned(page, stage, 50);
    const flickY = rest.y + 70 * rest.u;
    await finger(stage, 'pointermove', rest.x, flickY);
    await runClock(page, 50);
    await finger(stage, 'pointermove', rest.x, flickY - 75 * rest.u);
    await finger(stage, 'pointerup', rest.x, flickY - 75 * rest.u);
    // The game writes its state once a frame: step one before reading it.
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-throws', '1');
    await expect(stage).toHaveAttribute('data-last-tier', 'max');
    // One throw at a time: with one in the air, there is none in hand and a tap throws nothing.
    await expect(stage).toHaveAttribute('data-ready', '0');
    await page.touchscreen.tap(rest.x, rest.y);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-throws', '1');
    await page.screenshot({ path: info.outputPath('max-in-flight.png') });

    // It lands as the Finisher: eight impact frames through a long freeze, then slow motion, ズガァン, the screen cracked.
    for (let i = 0; i < 40 && (await stage.getAttribute('data-impact-hit')) !== 'finisher'; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-impact-hit', 'finisher');
    await expect(stage).toHaveAttribute('data-hp', '6');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    const looks: string[] = [];
    for (let at = 0; at < 760; at += 45) {
      const look = (await stage.getAttribute('data-impact')) ?? '';
      if (look && looks[looks.length - 1] !== look) looks.push(look);
      if ([0, 270, 540].includes(at)) await page.screenshot({ path: info.outputPath(`max-hit-frame-${at}.png`) });
      await runClock(page, 45);
    }
    await expect(stage).toHaveAttribute('data-impact-frames', '8');
    expect(looks).toContain('tint');
    await expect(stage).toHaveAttribute('data-slowmo', '1');
    await expect(stage).toHaveAttribute('data-word', 'MAX HIT');
    await page.screenshot({ path: info.outputPath('max-hit-drill.png') });
    await runClock(page, 1600);
    await expect(stage).toHaveAttribute('data-slowmo', '0');
    // The next shuriken rests in hand, not spinning.
    await expect(stage).toHaveAttribute('data-ready', '1');
    await expect(stage).toHaveAttribute('data-tier', 'none');

    // ---- A curved hit: FAST clockwise, tapped straight up, bends right into the Ghoster: a Heavy hit for 3. ----
    await circle(page, stage, 2, 1, true);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-tier', 'fast');
    await waitAligned(page, stage, 0);
    await finger(stage, 'pointerup', rest.x, rest.y + 70 * rest.u);
    await page.touchscreen.tap(rest.x, rest.y);
    for (let i = 0; i < 6; i++) await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-last-tier', 'fast');
    await page.screenshot({ path: info.outputPath('curve-right-flight.png') });
    await stepUntilLanded(page, stage);
    await expect(stage).toHaveAttribute('data-hp', '3');
    await expect(stage).toHaveAttribute('data-impact-hit', 'heavy');
    expect(Number(await stage.getAttribute('data-last-drift'))).toBeGreaterThan(20);
    await runClock(page, 600);

    // ---- FAST anticlockwise bends left; its 3 shreds the Ghoster: ビリビリッ and GHOSTED BACK. ----
    await circle(page, stage, 2, -1, true);
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-tier', 'fast');
    expect(Number(await stage.getAttribute('data-spin'))).toBeLessThan(0);
    await waitAligned(page, stage, 0);
    await finger(stage, 'pointerup', rest.x, rest.y + 70 * rest.u);
    await page.touchscreen.tap(rest.x, rest.y);
    await stepUntilLanded(page, stage);
    expect(Number(await stage.getAttribute('data-last-drift'))).toBeLessThan(-20);
    await expect(stage).toHaveAttribute('data-state', 'shredded');
    await expect(stage).toHaveAttribute('data-shreds', '1');
    await expect(stage).toHaveAttribute('data-hits', '3');
    await expect(stage).toHaveAttribute('data-word', 'GHOSTED BACK');
    await runClock(page, 450);
    // Eight from the MAX hit and four from each Heavy, once this one's frames have all shown.
    await expect(stage).toHaveAttribute('data-impact-frames', '16');
    await page.screenshot({ path: info.outputPath('shuriken-shredded.png') });

    // About 2.6 seconds of world time after the shred, it rises again with full health.
    let waited = 450;
    while ((await stage.getAttribute('data-state')) === 'shredded' && waited < 4000) {
      await runClock(page, 50);
      waited += 50;
    }
    expect(waited).toBeGreaterThan(2400);
    await expect(stage).toHaveAttribute('data-state', 'rising');
    await expect(stage).toHaveAttribute('data-hp', '12');
    await runClock(page, 800);
    await expect(stage).toHaveAttribute('data-state', 'alive');

    await page.getByTestId('activity-close').tap();
    await expect(page.getByTestId('activity')).toHaveCount(0);
    await expect(page.getByTestId('dashboard')).toBeVisible();
  } finally {
    await server.close();
  }
});
