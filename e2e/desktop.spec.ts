/** NOT YET RUN: desktop keeps its own header and none of the phone shell. */
import { expect, test } from '@playwright/test';

for (const path of ['/', '/tasks', '/finance', '/notes', '/canvas', '/worklinks', '/settings']) {
  test(`desktop ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('frovo_language', 'en'));
    await page.goto(`/__mock/login?as=owner&next=${path}`);
    await page.waitForURL((url) => !url.pathname.startsWith('/__mock'));
    await expect(page.getByRole('link', { name: 'Finance' }).first()).toBeVisible();
    await expect(page.locator('html.mweb')).toHaveCount(0);
    await expect(page.locator('.mweb-nav')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
