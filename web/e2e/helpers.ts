import { expect, type Page } from '@playwright/test';

/**
 * Opens the dashboard with the page's clock at the same instant as the
 * fixture server's, then stops that clock, so an effect moves only when a
 * test runs it forward and every picture is a chosen frame.
 */
export async function openAt(page: Page, url: string, nowUtc: string) {
  await page.clock.install({ time: new Date(nowUtc) });
  await page.goto(url);
  // A worker's first WebKit page compiles everything cold, which can take several seconds.
  await expect(page.getByTestId('dashboard')).toBeVisible({ timeout: 20_000 });
  // The effects module and PixiJS load behind the screen; wait for them before pausing time.
  await expect(page.locator('html')).toHaveAttribute('data-effects-ready', 'true', { timeout: 20_000 });
  // Pause a second ahead of the page's own clock, however long the load took: on a
  // busy PC this call can take over 50 ms to reach the page, and a clock cannot be
  // paused in its past.
  const pageNow = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(pageNow + 1000));
}

export async function breakSeal(page: Page) {
  await expect(page.getByTestId('sealed-reward')).toBeVisible();
  await page.getByText('Tap to break the seal').tap();
  await expect(page.getByTestId('effect')).toBeAttached();
}

/** Moves the paused page clock forward in animation-frame steps. */
export async function runClock(page: Page, ms: number) {
  await page.clock.runFor(ms);
}
