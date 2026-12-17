// Intent (the fix for stalled page requests): the test pages are served in the test process
// through Playwright's routes, never over 127.0.0.1, because the test PC's
// antivirus sometimes holds every loopback socket call for 10 to 30 s and
// stalled tests and the dashboard's first load. No response the page reads,
// its first load or a check-in's POST, may come from a server WebKit
// connected to.
import { expect, type Response } from '@playwright/test';
import { startHabitServer, test } from './habit-server.ts';
import { openAt } from './helpers.ts';

// Monday 14 December 2026, 10 PM Sydney summer time (UTC+11).
const TEN_PM = '2026-12-14T11:00:00.000Z';

test('the dashboard loads and checks in with no response coming over a socket', async ({ page }) => {
  const server = await startHabitServer({ now: TEN_PM, streak: 4, checkedTonight: false });
  try {
    const responses: Response[] = [];
    page.on('response', (r) => responses.push(r));
    await openAt(page, server.url, TEN_PM);
    const checkIn = page.waitForResponse((r) => r.request().method() === 'POST');
    await page.getByTestId('switch-check-in').tap();
    expect((await checkIn).ok()).toBe(true);

    const seen = responses.map((r) => `${r.request().method()} ${new URL(r.url()).pathname}`);
    expect(seen).toContain('GET /');
    expect(seen).toContain('GET /api/today');
    expect(seen.some((s) => /^GET \/assets\/.+\.js$/.test(s)), seen.join('\n')).toBe(true);
    expect(seen.some((s) => s.startsWith('POST /api/')), seen.join('\n')).toBe(true);
    const overSockets: string[] = [];
    for (const r of responses) {
      const addr = await r.serverAddr();
      if (addr) overSockets.push(`${r.url()} from ${addr.ipAddress}:${addr.port}`);
    }
    expect(overSockets).toEqual([]);
  } finally {
    await server.close();
  }
});
