// Intent (approved plan, "Streak tiers"): each tier's check-in plays the seal
// slam with the layers its ladder row adds on top of every tier below it, and
// a chat check-in waits behind a seal that a tap breaks.
import { expect, test } from '@playwright/test';
import { startHabitServer } from './habit-server.ts';
import { breakSeal, openAt, runClock } from './helpers.ts';

const TEN_PM = '2026-12-14T11:00:00.000Z'; // 10:00 PM Mon 14 Dec, Sydney summer time

// The ladder as the approved plan's card lists it, one row per tier.
const ROW = {
  Spark: ['flash', 'pop'],
  Ignite: ['speed-lines', 'sting'],
  Fury: ['shake', 'don'],
  Rampage: ['impact-frame'],
  Ascend: ['shockwave'],
  Overdrive: ['lightning', 'colour-split'],
  Legend: ['cut-in'],
  Mythic: ['shatter'],
  Transcend: ['gold'],
};
const ORDER = Object.keys(ROW) as (keyof typeof ROW)[];
const upTo = (tier: keyof typeof ROW) => ORDER.slice(0, ORDER.indexOf(tier) + 1).flatMap((t) => ROW[t]);

// A night just past each milestone, so the ordinary two-second effect plays.
// Tonight's check-in id equals its night here, and none of these ids rolls Critical.
// frameMs is when that tier's newest layer is on screen, for its picture.
const CASES: { tier: keyof typeof ROW; night: number; frameMs: number }[] = [
  { tier: 'Spark', night: 2, frameMs: 560 },
  { tier: 'Ignite', night: 4, frameMs: 520 },
  { tier: 'Fury', night: 8, frameMs: 560 },
  { tier: 'Rampage', night: 15, frameMs: 265 },
  { tier: 'Ascend', night: 31, frameMs: 660 },
  { tier: 'Overdrive', night: 62, frameMs: 620 },
  { tier: 'Legend', night: 101, frameMs: 1040 },
  { tier: 'Mythic', night: 181, frameMs: 1150 },
  { tier: 'Transcend', night: 366, frameMs: 1150 },
];

for (const c of CASES) {
  test(`night ${c.night} plays ${c.tier}: the seal slam with every layer up to its ladder row`, async ({ page }, info) => {
    const server = await startHabitServer({ now: TEN_PM, streak: c.night, checkedTonight: true, tonightSource: 'chat' });
    try {
      await openAt(page, server.url, TEN_PM);
      await expect(page.getByTestId('streak-number')).toHaveText(String(c.night));
      await expect(page.getByTestId('tier-name')).toContainText(c.tier.toUpperCase());
      await breakSeal(page);
      const effect = page.getByTestId('effect');
      await expect(effect).toHaveAttribute('data-tier', c.tier);

      await runClock(page, c.frameMs);
      await page.screenshot({ path: info.outputPath(`tier-${String(ORDER.indexOf(c.tier) + 1)}-${c.tier.toLowerCase()}.png`) });

      // Run past the end: the effect removes itself and the reward is marked seen.
      const variant = await effect.getAttribute('data-variant');
      await runClock(page, 2600 - c.frameMs);
      await expect(effect).toHaveCount(0);
      const played = (await page.locator('body').getAttribute('data-last-effect-played'))!.split(' ');
      expect(played.sort()).toEqual(upTo(c.tier).sort());
      expect(variant).toBe('ordinary');
      await expect(page.getByTestId('sealed-reward')).toHaveCount(0);
      const today = await (await page.request.get(`${server.url}/api/today`)).json();
      expect(today.celebrations).toEqual([]);
    } finally {
      await server.close();
    }
  });
}
