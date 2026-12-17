// Intent (the owner's ask, the checklist plan piece 3): a read-only data page at /data,
// linked from the dashboard footer, with a tab per table and view, NULL shown
// muted, weekly_progress showing met and extras, and no edit, delete or
// export controls. Since the charts were added (charts.spec.ts) the page opens
// on its Charts tab, and the tables follow it.
import { expect } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt } from './helpers.ts';

// Sydney summer time (UTC+11); the week of 7 Dec ends at 4 AM Monday 14 Dec.
const THU_10_DEC_8PM = '2026-12-10T09:00:00.000Z';
const SAT_12_DEC_8PM = '2026-12-12T09:00:00.000Z';
const SUN_13_DEC_8PM = '2026-12-13T09:00:00.000Z';
const SUN_13_DEC_9PM = '2026-12-13T10:00:00.000Z';
const MON_14_DEC_10PM = '2026-12-14T11:00:00.000Z';

test('the footer’s Data link opens a read-only tab per table and view', async ({ page }, info) => {
  const server = await startHabitServer({ now: THU_10_DEC_8PM, streak: 3, checkedTonight: false, onDisk: true });
  try {
    // Gym's target is 2 a week: three sessions in the week of 7 Dec meet it with one extra.
    server.service.checkIn('tap', 'gym');
    server.setNow(SAT_12_DEC_8PM);
    server.service.checkIn('tap', 'gym');
    server.setNow(SUN_13_DEC_8PM);
    server.service.checkIn('tap', 'gym');
    server.setNow(SUN_13_DEC_9PM);
    server.service.checkIn('tap', 'job-applications');
    server.setNow(MON_14_DEC_10PM);
    server.service.checkIn('tap', 'gym');
    // Taps play their reward as they are made; left unseen, each habit's
    // sealed reward would cover the dashboard and its Data link.
    for (const c of server.service.today().celebrations) server.service.markSeen(c.id);

    await openAt(page, server.url, MON_14_DEC_10PM);
    await page.getByTestId('data-link').tap();
    await expect(page).toHaveURL(/\/data$/);
    await expect(page.getByRole('tab')).toHaveText([
      /^Charts$/,
      /^habits11$/,
      /^checkins8$/,
      /^weekly_progress3view$/,
      /^schema_migrations4$/,
    ]);

    // habits: its per_night is NULL for job applications, shown as a muted NULL.
    await page.getByTestId('tab-habits').tap();
    await expect(page).toHaveURL(/\/data\?table=habits$/);
    await expect(page.getByTestId('tab-habits')).toHaveAttribute('aria-selected', 'true');
    const nullCell = page.getByTestId('data-table').locator('td.null').first();
    await expect(nullCell).toHaveText('NULL');
    const [nullColour, textColour] = await page.evaluate(() => {
      const nul = document.querySelector('td.null')!;
      const text = document.querySelector('td:not(.null)')!;
      return [getComputedStyle(nul).color, getComputedStyle(text).color];
    });
    expect(nullColour).not.toBe(textColour);
    await nullCell.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('data-habits.png') });

    await page.getByTestId('tab-weekly_progress').tap();
    await expect(page.getByTestId('data-summary')).toHaveText('Rows 1–3 of 3, newest first');
    const table = page.getByTestId('data-table');
    await expect(table.locator('th')).toHaveText(['habit_id', 'week', 'target_count', 'done', 'met', 'extras']);
    await expect(table.locator('tbody tr')).toHaveText([
      ['gym', '2026-12-14', '2', '1', '0', '0'].join(''),
      ['job-applications', '2026-12-07', '5', '1', '0', '0'].join(''),
      ['gym', '2026-12-07', '2', '3', '1', '1'].join(''),
    ]);
    // This week's row is shaded as tonight's week.
    await expect(table.locator('tbody tr').first()).toHaveClass('now');
    await table.locator('th').last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('data-weekly-progress.png') });

    await page.getByTestId('tab-checkins').tap();
    await expect(table.locator('tbody tr').first()).toContainText('gym2026-12-14');
    await page.screenshot({ path: info.outputPath('data-checkins.png') });

    // Read-only: nothing to type in, and no buttons beyond the Charts tab and the four table tabs.
    await expect(page.locator('input, textarea, select, [contenteditable], a[download]')).toHaveCount(0);
    await expect(page.locator('button')).toHaveCount(5);
  } finally {
    await server.close();
  }
});
