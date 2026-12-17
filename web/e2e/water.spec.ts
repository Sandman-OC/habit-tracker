// Intent (the checklist plan, water piece, and the owner's words: "checking
// 'drink water' plays an animation of some crazy impact frame anime water
// move animation, sound and vibration if possible"): ticking Drink water
// plays Tidal Burst, a wave that sweeps the screen, lands on the row as a
// black-and-white impact frame and splashes, printing HYDRATED.
//
// Intent (the second-round games plan, part 5, for the owner's "Toss bottles of water to a
// man at the beach. He grows bigger and more muscly with each water bottle
// toss. Men and women crowd near him the larger he gets. When you meet the
// threshold, you win, and the man pukes the water out of his mouth, like a
// violent water jet, pushing away and knocking back the ground around him
// individually. Mix in some impact frames for some of the water jets he
// emits"): the tick unlocks Hydro Hunk. A wide toss lands in the sand; a
// flick into his hands is caught, even after the thumb rests on the bottle
// first (the live game first measured that as a weak toss), and he grows at every third catch while
// people gather from the third catch, one a catch, up to ten. The twelfth sets
// off a Finisher and the jet, which knocks the bystanders back one at a time,
// each with its own freeze and impact frame, tears up the sand and lands its
// impact frames on its strongest bursts; then he shrinks back, HYDRATED, and
// it starts again. The owner chose clean for every activity: water and
// sand, no blood.
import { expect, type Locator, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-17T11:00:00.000Z';

const data = (stage: Locator, key: string) => stage.evaluate((el, k) => (el as HTMLElement).dataset[k] ?? '', key);
const num = async (stage: Locator, key: string) => Number(await data(stage, key));

/**
 * A finger flick from the bottle: down, resting still for `restMs`, held
 * `ms`, then up `dx`, `dy` phone units away (the plan's 360 x 700 phone,
 * stretched to the screen).
 * Playwright's touchscreen only taps, so the flick is dispatched as the
 * pointer events an iPhone finger sends.
 */
async function flick(page: Page, stage: Locator, dx: number, dy: number, ms: number, restMs = 0) {
  const { width: W, height: H } = page.viewportSize()!;
  const from = { x: await num(stage, 'bottleX'), y: await num(stage, 'bottleY') };
  const to = { x: from.x + (dx * W) / 360, y: from.y + (dy * H) / 700 };
  const send = (type: string, p: { x: number; y: number }) =>
    stage.evaluate(
      (el, { type, p }) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true })),
      { type, p },
    );
  await send('pointerdown', from);
  if (restMs) await runClock(page, restMs);
  await runClock(page, ms);
  await send('pointermove', to);
  await send('pointerup', to);
  // The stage reports its state once a frame.
  await runClock(page, 16);
}

/** Steps the clock `ms` at a time (one animation frame by default) until the stage reports `value`. */
async function stepUntil(page: Page, stage: Locator, key: string, value: string, steps = 400, ms = 16) {
  for (let i = 0; i < steps && (await data(stage, key)) !== value; i++) await runClock(page, ms);
  expect(await data(stage, key)).toBe(value);
}

/** A quick flick straight up into his hands, then through the chug and flex until the next bottle waits. */
async function catchOne(page: Page, stage: Locator, n: number) {
  await stepUntil(page, stage, 'bottleReady', '1', 100, 50);
  await flick(page, stage, 0, -150, 100);
  await stepUntil(page, stage, 'catches', String(n), 100, 50);
}

test('ticking Drink water (2L) plays Tidal Burst: the wave, a black-and-white impact frame on the row, the splash and HYDRATED', async ({ page }, info) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);
    await expect(page.getByTestId('hint-water')).toHaveText('Daily · tick for Tidal Burst');
    await expect(page.getByTestId('play-water')).toHaveCount(0);

    await page.getByTestId('switch-water').tap();
    const fx = page.getByTestId('effect');
    await expect(fx).toHaveAttribute('data-effect', 'tidal-burst');
    await expect(fx).toHaveAttribute('aria-label', 'Drink water (2L): Tidal Burst, HYDRATED. Tap to skip.');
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
    await expect(page.getByTestId('hint-water')).toHaveText('Hydro Hunk unlocked');
    await expect(page.getByTestId('play-water')).toBeVisible();
  } finally {
    await server.close();
  }
});

test('Hydro Hunk by touch: a wide toss misses, twelve catches grow him and draw a crowd of ten, the jet knocks them back one by one, and it starts again', async ({ page }, info) => {
  test.setTimeout(900_000);
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: true, tonightSource: 'tap' });
  try {
    server.service.checkIn('tap', 'water');
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);
    await openAt(page, server.url, TEN_PM);

    await page.getByTestId('play-water').tap();
    await expect(page.getByTestId('hydro')).toHaveAttribute('data-step', 'ready');
    expect(await page.getByTestId('hydro-switch').evaluate((el) => [el.tagName, (el as HTMLInputElement).type, el.hasAttribute('switch')])).toEqual([
      'INPUT',
      'checkbox',
      true,
    ]);
    await page.screenshot({ path: info.outputPath('hunk-start-screen.png') });
    await page.getByTestId('hydro-start').tap();
    const stage = page.getByTestId('hydro-stage');
    // The game loads its code after the tap; step the clock only once it has started. WebGL's start
    // in WebKit on Windows has taken past the default 5 seconds on a busy PC.
    await expect(stage).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    await runClock(page, 200);
    await expect(stage).toHaveAttribute('data-bottle-ready', '1');
    await expect(stage).toHaveAttribute('data-stage', '0');
    await expect(stage).toHaveAttribute('data-crowd', '0');
    await page.screenshot({ path: info.outputPath('hunk-skinny.png') });

    // A tap on the bottle tosses nothing.
    await page.touchscreen.tap(await num(stage, 'bottleX'), await num(stage, 'bottleY'));
    await runClock(page, 50);
    await expect(stage).toHaveAttribute('data-state', 'ready');
    await expect(stage).toHaveAttribute('data-tosses', '0');

    // A flick up and off to the right is wide: it lands in the sand with a puff, and a new bottle comes.
    await flick(page, stage, 100, -100, 80);
    await expect(stage).toHaveAttribute('data-state', 'flying');
    await runClock(page, 200);
    await page.screenshot({ path: info.outputPath('hunk-toss-wide.png') });
    await stepUntil(page, stage, 'misses', '1');
    await runClock(page, 60);
    await page.screenshot({ path: info.outputPath('hunk-miss-puff.png') });
    await expect(stage).toHaveAttribute('data-catches', '0');

    // A thumb that rests on the bottle for most of a second before flicking straight up still tosses it into his
    // hands: the toss takes the finger's speed as it lets go. Caught, chugged, crumpled, then a flex.
    await stepUntil(page, stage, 'bottleReady', '1');
    await flick(page, stage, 0, -150, 100, 900);
    await runClock(page, 160);
    await page.screenshot({ path: info.outputPath('hunk-toss-up.png') });
    await stepUntil(page, stage, 'state', 'chug');
    await expect(stage).toHaveAttribute('data-catches', '1');
    await runClock(page, 500);
    await page.screenshot({ path: info.outputPath('hunk-chug.png') });
    await stepUntil(page, stage, 'state', 'flex');
    await runClock(page, 120);
    await page.screenshot({ path: info.outputPath('hunk-flex.png') });

    // Every third catch changes his drawing; from the third, one more person per catch.
    const expectations: Record<number, { stage: string; crowd: string; shot?: string }> = {
      2: { stage: '0', crowd: '0' },
      3: { stage: '1', crowd: '1', shot: 'hunk-fit' },
      5: { stage: '1', crowd: '3' },
      6: { stage: '2', crowd: '4', shot: 'hunk-buff' },
      9: { stage: '3', crowd: '7', shot: 'hunk-huge' },
      11: { stage: '3', crowd: '9' },
    };
    for (let n = 2; n <= 11; n++) {
      await catchOne(page, stage, n);
      const want = expectations[n];
      if (!want) continue;
      await stepUntil(page, stage, 'state', 'flex');
      await expect(stage).toHaveAttribute('data-stage', want.stage);
      await expect(stage).toHaveAttribute('data-crowd', want.crowd);
      if (want.stage !== expectations[n - 1]?.stage && n % 3 === 0) {
        // A new drawing lands a light hit: a short freeze on his silhouette.
        await runClock(page, 16);
        await expect(stage).toHaveAttribute('data-impact-hit', 'light');
        await expect(stage).toHaveAttribute('data-hitstop', '1');
      }
      if (want.shot) {
        await stepUntil(page, stage, 'bottleReady', '1', 100, 50);
        await runClock(page, 900);
        await page.screenshot({ path: info.outputPath(`${want.shot}.png`) });
      }
    }
    const grownTo = Number(await data(stage, 'grow'));
    // Ten catches have been drunk: he stands at ten thirds of the way through his four drawings.
    expect(grownTo).toBeCloseTo(10 / 3, 1);

    // The twelfth: a full crowd, then he freezes, cheeks ballooning, stomach gurgling.
    await catchOne(page, stage, 12);
    await stepUntil(page, stage, 'state', 'flex');
    await expect(stage).toHaveAttribute('data-crowd', '10');
    await stepUntil(page, stage, 'state', 'brew');
    await runClock(page, 1300);
    await page.screenshot({ path: info.outputPath('hunk-brew.png') });
    const framesBefore = await num(stage, 'impactFrames');

    // The jet bursts out under a Finisher: a long freeze and eight impact frames.
    await stepUntil(page, stage, 'state', 'jet');
    await runClock(page, 16);
    await expect(stage).toHaveAttribute('data-impact-hit', 'finisher');
    await expect(stage).toHaveAttribute('data-hitstop', '1');
    await page.screenshot({ path: info.outputPath('hunk-finisher.png') });
    await runClock(page, 400);
    await page.screenshot({ path: info.outputPath('hunk-finisher-2.png') });

    // The sweep: each person is knocked back on their own, each with a light hit of their own. A knock's
    // 130 ms freeze holds the jet still, so two can never land within one 48 ms step.
    let seen = 0;
    let shots = 0;
    for (let i = 0; i < 400 && seen < 10; i++) {
      await runClock(page, 48);
      const k = await num(stage, 'knocked');
      if (k === seen) continue;
      expect(k, 'one person at a time').toBe(seen + 1);
      seen = k;
      await runClock(page, 16);
      await expect(stage).toHaveAttribute('data-impact-hit', 'light');
      await expect(stage).toHaveAttribute('data-hitstop', '1');
      await expect(stage).toHaveAttribute('data-impact', 'black');
      if (shots < 2 && (k === 2 || k === 6)) {
        shots++;
        await page.screenshot({ path: info.outputPath(`hunk-knock-${k}.png`) });
        // Still inside this knock's 130 ms freeze, so the next person cannot be knocked during the jump.
        await runClock(page, 60);
        await page.screenshot({ path: info.outputPath(`hunk-knock-${k}-after.png`) });
      }
    }
    expect(seen).toBe(10);
    // Each of the ten once: every slot in the order appears once.
    const order = (await data(stage, 'knockOrder')).split(' ').map(Number);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    await stepUntil(page, stage, 'state', 'recover', 200, 50);
    await page.screenshot({ path: info.outputPath('hunk-after-jet.png') });
    await expect(stage).toHaveAttribute('data-knocked', '10');
    await expect(stage).toHaveAttribute('data-surges', '3');
    await expect(stage).toHaveAttribute('data-torn', '14');
    // Eight Finisher frames, two on each of three strongest bursts and one on each of ten people.
    expect((await num(stage, 'impactFrames')) - framesBefore).toBe(8 + 6 + 10);

    // He shrinks back, coughs and gives a thumbs up: HYDRATED. The crowd gets up dazed and wanders off.
    await stepUntil(page, stage, 'hydrated', '1', 100, 50);
    await runClock(page, 300);
    await page.screenshot({ path: info.outputPath('hunk-hydrated.png') });
    await expect(stage).toHaveAttribute('data-grow', '0.00');
    await runClock(page, 900);
    await page.screenshot({ path: info.outputPath('hunk-dazed.png') });

    // And it starts again: skinny, no crowd, a new bottle.
    await stepUntil(page, stage, 'rounds', '1', 150, 50);
    await expect(stage).toHaveAttribute('data-catches', '0');
    await expect(stage).toHaveAttribute('data-crowd', '0');
    await expect(stage).toHaveAttribute('data-stage', '0');
    await stepUntil(page, stage, 'bottleReady', '1');
    await page.screenshot({ path: info.outputPath('hunk-again.png') });

    // Back to tonight's checklist, with the habit still ticked.
    await page.getByRole('button', { name: 'Leave Hydro Hunk' }).tap();
    await expect(page.getByTestId('hydro')).toHaveCount(0);
    await expect(page.getByTestId('switch-water')).toBeChecked();
  } finally {
    await server.close();
  }
});
