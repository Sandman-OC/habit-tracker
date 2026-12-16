// Intent (captain, this task): "add other ways and filters to view the data
// ... user friendly fun ways to view it (e.g, bar charts, pie, ... different
// coloured men or women representing each habit and they become ... more
// obese to reflect their quantity, running race animation ending with the
// podium of the most consistent habits actioned etc)". The data page opens on
// a Charts tab whose filters (range, source, habits) reach every view, and the
// page stays read-only.
import { expect, type Page } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt, runClock } from './helpers.ts';
import { FORTNIGHT_NOW, seedFortnight } from './fortnight.ts';
import { PODIUM_MS, RACE_MS } from '../src/components/charts/RaceView.tsx';

/** Each bar's habit and number, top to bottom. */
async function bars(page: Page) {
  const rows = page.getByTestId('bars').locator('li');
  const ids = await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.replace('bar-', '')));
  const values = await rows.getByTestId('bar-value').allTextContents();
  return ids.map((id, i) => `${id} ${values[i]}`);
}

test('the data page opens on charts: filtered bars and pie, the race to the podium, chonks, the jar, the clock and the list', async ({ page }, info) => {
  const server = await startHabitServer({ now: FORTNIGHT_NOW, streak: 14, checkedTonight: true, tonightSource: 'tap', onDisk: true });
  try {
    seedFortnight(server);
    await openAt(page, server.url, FORTNIGHT_NOW);
    await page.getByTestId('data-link').tap();
    await expect(page).toHaveURL(/\/data$/);
    await expect(page.getByTestId('charts-tab')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('view-bars')).toHaveAttribute('aria-pressed', 'true');

    // The fortnight's ticks per habit, most first; a tie keeps the checklist's order.
    await expect.poll(() => bars(page)).toEqual([
      'check-in 14',
      'water 12',
      'softdev 9',
      'walk 7',
      'job-applications 7',
      'diet 6',
      'gym 4',
      'sleep 2',
      'food-prep 2',
      'friends 1',
      'clean 0',
    ]);
    await page.screenshot({ path: info.outputPath('charts-bars.png'), fullPage: true, animations: 'disabled' });

    // The last 7 nights are 8 to 14 December.
    await page.getByTestId('range-7').tap();
    await expect.poll(() => bars(page)).toEqual([
      'check-in 7',
      'water 6',
      'walk 5',
      'softdev 5',
      'job-applications 5',
      'diet 2',
      'gym 2',
      'sleep 1',
      'food-prep 1',
      'friends 0',
      'clean 0',
    ]);
    await page.screenshot({ path: info.outputPath('charts-bars-7-nights.png'), fullPage: true, animations: 'disabled' });
    await page.getByTestId('range-all').tap();

    // Only the evening check-in came by chat, every night but tonight's tap.
    await page.getByTestId('source-chat').tap();
    await expect(page.getByTestId('bar-check-in').getByTestId('bar-value')).toHaveText('13');
    await expect(page.getByTestId('bar-water').getByTestId('bar-value')).toHaveText('0');
    await page.getByTestId('source-any').tap();

    // Consistency: nights or weeks met since each habit started, tonight's open ones aside.
    await page.getByTestId('metric-consistency').tap();
    await expect.poll(() => bars(page)).toEqual([
      'check-in 100%',
      'water 86%',
      'softdev 75%',
      'walk 54%',
      'job-applications 50%',
      'gym 50%',
      'friends 50%',
      'diet 46%',
      'sleep 22%',
      'food-prep 0%',
      'clean —',
    ]);
    await expect(page.getByTestId('bar-water').locator('.bar-detail')).toHaveText('12 / 14 nights');
    // Clean spaces was added after this fortnight, so it has no week to count yet.
    await expect(page.getByTestId('bar-clean').locator('.bar-detail')).toHaveText('not started');
    await page.screenshot({ path: info.outputPath('charts-bars-consistency.png'), fullPage: true, animations: 'disabled' });

    // Weekly keeps the five weekly habits; one habit's chip takes it back out.
    await page.getByTestId('habits-week').tap();
    await expect(page.getByTestId('bars').locator('li')).toHaveCount(5);
    await page.getByTestId('habit-chip-gym').tap();
    await expect(page.getByTestId('habit-chip-gym')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('bars').locator('li')).toHaveCount(4);
    await expect(page.getByTestId('bar-gym')).toHaveCount(0);
    await page.getByTestId('habits-all').tap();

    await page.getByTestId('view-pie').tap();
    await expect(page).toHaveURL(/\/data\?view=pie$/);
    await expect(page.getByTestId('pie-total')).toHaveText('64 ticks');
    await expect(page.getByTestId('pie').locator('[data-habit]')).toHaveCount(10);
    await expect(page.getByTestId('pie-check-in')).toHaveText('Evening check-in1422%');
    await page.screenshot({ path: info.outputPath('charts-pie.png'), fullPage: true, animations: 'disabled' });

    // The race runs night by night, then the three most consistent take the podium.
    await page.getByTestId('view-race').tap();
    const raceSvg = page.getByTestId('race');
    await expect(raceSvg).toHaveAttribute('data-state', 'running');
    await runClock(page, RACE_MS / 2);
    await expect(raceSvg).toHaveAttribute('data-state', 'running');
    const x = async (id: string) => Number(await page.getByTestId(`runner-${id}`).getAttribute('data-x'));
    expect(await x('check-in')).toBeGreaterThan(await x('sleep'));
    await page.screenshot({ path: info.outputPath('charts-race-running.png'), fullPage: true });
    await runClock(page, PODIUM_MS - RACE_MS / 2 + 1500);
    await expect(raceSvg).toHaveAttribute('data-state', 'podium');
    await expect(page.getByTestId('race-night')).toHaveText('FINISH');
    await expect(page.getByTestId('podium-1')).toHaveAttribute('data-habit', 'check-in');
    await expect(page.getByTestId('podium-2')).toHaveAttribute('data-habit', 'water');
    await expect(page.getByTestId('podium-3')).toHaveAttribute('data-habit', 'softdev');
    await expect(page.getByTestId('race-standings').locator('li').first()).toHaveText('1Evening check-in100%14 / 14 nights');
    await expect(page.getByTestId('race-standings').locator('li').last()).toHaveText('DNSClean spaces—not started');
    await page.screenshot({ path: info.outputPath('charts-race-podium.png'), fullPage: true });

    // The most ticked habit is the roundest; an unticked one stays a twig.
    await page.getByTestId('view-chonk').tap();
    await runClock(page, 3000);
    await expect(page.getByTestId('chonk-check-in')).toHaveAttribute('data-girth', '1.000');
    await expect(page.getByTestId('chonk-water')).toHaveAttribute('data-girth', (12 / 14).toFixed(3));
    await expect(page.getByTestId('chonk-check-in')).toContainText('14 ticks · Absolute unit');
    await expect(page.getByTestId('chonk-clean')).toContainText('0 ticks · Twig');
    await page.screenshot({ path: info.outputPath('charts-chonk.png'), fullPage: true });

    // One gumball per tick.
    await page.getByTestId('view-jar').tap();
    const jar = page.getByTestId('jar');
    await expect(jar).toHaveAttribute('data-balls', '64');
    await expect(jar).toHaveAttribute('data-state', 'pouring');
    await runClock(page, 3000);
    await expect(jar).toHaveAttribute('data-state', 'settled');
    await page.screenshot({ path: info.outputPath('charts-jar.png'), fullPage: true });

    // The evening check-in's 14 ticks at 9 PM make it the busiest hour.
    await page.getByTestId('view-clock').tap();
    await expect(page.getByTestId('clock').locator('.clock-dot')).toHaveCount(64);
    await expect(page.getByTestId('clock-busiest')).toHaveText('9 PM');
    await expect(page.getByTestId('clock-sleep')).toContainText('usually 8:00 AM');
    await page.screenshot({ path: info.outputPath('charts-clock.png'), fullPage: true });

    // Every tick in words, newest first, 60 at a time.
    await page.getByTestId('view-list').tap();
    await expect(page.getByTestId('tick-row')).toHaveCount(60);
    await expect(page.getByTestId('tick-row').first()).toHaveText('10:08 PMSoftdev practicetap');
    await page.getByTestId('ticks-more').tap();
    await expect(page.getByTestId('tick-row')).toHaveCount(64);
    await page.screenshot({ path: info.outputPath('charts-list.png'), fullPage: true });

    // Still read-only: nothing to type in, and no button edits, deletes or exports.
    await expect(page.locator('input, textarea, select, [contenteditable], a[download]')).toHaveCount(0);
    const labels = await page.locator('button').allTextContents();
    expect(labels.filter((l) => /edit|delete|remove|export|download|save/i.test(l))).toEqual([]);

    // A link to a view opens on it.
    await page.goto(`${server.url}/data?view=race`);
    await expect(page.getByTestId('view-race')).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await server.close();
  }
});
