// Intent (approved plan for a public demo employers can open): each visitor
// gets their own made-up habit history with the evening check-in on a
// 29-night streak, so the first tap reaches Ascend at 30; they can play an
// activity, open the data page with no Cloudflare table listed, and press
// Reset demo for a fresh copy. Two browsers never see each other's data, the
// demo has no MCP endpoint, and a sandbox is deleted once it sits idle.
import { expect, test, type Page } from '@playwright/test';
import { IDLE_SECONDS } from '../playwright.config.ts';

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });

async function openDashboard(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('dashboard')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('html')).toHaveAttribute('data-effects-ready', 'true', { timeout: 30_000 });
}

async function today(page: Page) {
  const res = await page.request.get('/api/today');
  expect(res.status()).toBe(200);
  return (await res.json()) as { streak: { current: number; doneTonight: boolean }; tier: { name: string } };
}

test('a visitor ticks the check-in to Ascend, plays an activity, reads the data and resets', async ({ page }) => {
  await openDashboard(page);
  await expect(page.getByTestId('demo-bar')).toContainText('Demo, made-up data');
  await expect(page.getByTestId('streak-number')).toHaveText('29');
  await expect(page.getByTestId('tier-name')).toContainText('RAMPAGE');
  await shot(page, '1-seeded');

  await page.getByTestId('row-check-in').tap();
  await expect(page.getByTestId('effect')).toBeAttached();
  await expect(page.getByTestId('effect')).toHaveAttribute('data-tier', 'Ascend');
  await page.waitForTimeout(700);
  await shot(page, '2-ascend-effect');
  await expect(page.getByTestId('effect')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('streak-number')).toHaveText('30');
  await expect(page.getByTestId('tier-name')).toContainText('ASCEND');
  expect((await today(page)).tier.name).toBe('Ascend');
  await shot(page, '3-ascend');

  // The check-in's activity is the Strike the Slacker fight.
  await page.getByTestId('play-check-in').tap();
  await expect(page.getByTestId('fight')).toHaveAttribute('data-step', 'ready');
  await page.getByTestId('fight-start').tap();
  await expect(page.getByTestId('fight-stage')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await shot(page, '4-activity');
  await page.getByLabel('Leave the fight').tap();
  await expect(page.getByTestId('fight')).toHaveCount(0);

  await page.getByTestId('data-link').tap();
  await expect(page.getByTestId('charts')).toBeVisible({ timeout: 20_000 });
  await shot(page, '5-data-charts');
  const tabs = await page.locator('[data-testid^="tab-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(tabs).toEqual(expect.arrayContaining(['tab-checkins', 'tab-habits', 'tab-schema_migrations', 'tab-weekly_progress']));
  expect(tabs.filter((t) => t!.startsWith('tab-_cf_'))).toEqual([]);
  await page.getByTestId('tab-checkins').tap();
  await expect(page.getByTestId('data-table')).toBeVisible();
  await shot(page, '6-data-checkins');

  await openDashboard(page);
  await expect(page.getByTestId('streak-number')).toHaveText('30');
  await page.getByRole('button', { name: 'Reset demo' }).tap();
  await expect(page.getByTestId('streak-number')).toHaveText('29');
  await expect(page.getByRole('button', { name: 'Reset demo' })).toBeEnabled();
  const after = await today(page);
  expect(after.streak).toEqual({ current: 29, best: 29, doneTonight: false });
  await shot(page, '7-after-reset');
});

test('two browsers each get their own sandbox', async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  try {
    const pageA = await a.newPage();
    await openDashboard(pageA);
    await pageA.getByTestId('row-check-in').tap();
    await expect(pageA.getByTestId('effect')).toBeAttached();
    await expect(pageA.getByTestId('effect')).toHaveCount(0, { timeout: 30_000 });
    await expect(pageA.getByTestId('streak-number')).toHaveText('30');

    const pageB = await b.newPage();
    await openDashboard(pageB);
    await expect(pageB.getByTestId('streak-number')).toHaveText('29');
    expect((await today(pageB)).streak.doneTonight).toBe(false);
    expect((await today(pageA)).streak.doneTonight).toBe(true);
    await pageB.screenshot({ path: test.info().outputPath('8-second-browser.png') });
  } finally {
    await a.close();
    await b.close();
  }
});

test('the demo has no MCP endpoint', async ({ baseURL }) => {
  // On exactly /mcp, the Worker's 404 arrives under a chunked header with a
  // broken body: Cloudflare's edge sends the JSON without chunk framing, and
  // wrangler's local workerd sends no body. Playwright's request client
  // rejects that as a parse error before giving the status. fetch resolves on
  // the status line, so the test reads only that.
  const mcp = new URL('/mcp', baseURL);
  const post = await fetch(mcp, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  await post.body?.cancel();
  expect(post.status).toBe(404);
  const get = await fetch(mcp);
  await get.body?.cancel();
  expect(get.status).toBe(404);
});

test('an idle sandbox is deleted and the next visit gets a fresh one', async ({ page }) => {
  // A deployed demo waits a whole day; only the local Worker's idle time is short.
  test.skip(!!process.env.DEMO_URL, 'needs the local Worker with a short idle time');
  await openDashboard(page);
  await page.getByTestId('row-check-in').tap();
  await expect(page.getByTestId('effect')).toBeAttached();
  await expect(page.getByTestId('effect')).toHaveCount(0, { timeout: 30_000 });
  expect((await today(page)).streak.doneTonight).toBe(true);
  // No request in between, so nothing renews the alarm while it runs out.
  await page.close();
  await new Promise((r) => setTimeout(r, (IDLE_SECONDS + 4) * 1000));
  const fresh = await page.context().newPage();
  expect((await today(fresh)).streak).toEqual({ current: 29, best: 29, doneTonight: false });
});

// Intent (careful review of this demo): an API call without the page's cookie
// must not make and seed a sandbox, or a client that drops cookies would spend
// the free plan's daily writes for every visitor.
test('an API call without the cookie gets one, and no sandbox until it comes back with it', async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
  try {
    const bare = await request.get('/api/today');
    expect(bare.status()).toBe(428);
    expect(await bare.json()).toEqual({ error: 'Reload the page to start the demo.' });
    expect(bare.headers()['set-cookie']).toMatch(/^demo_sandbox=[0-9a-f]{32};/);

    const withCookie = await request.get('/api/today');
    expect(withCookie.status()).toBe(200);
    expect((await withCookie.json()).streak.current).toBe(29);
  } finally {
    await request.dispose();
  }
});
