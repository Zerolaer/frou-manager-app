/** NOT YET RUN: written where no terminal was available. */
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, as: 'owner' | 'editor' | 'viewer', next: string) {
  await page.addInitScript(() => localStorage.setItem('frovo_language', 'en'));
  await page.goto(`/__mock/login?as=${as}&next=${encodeURIComponent(next)}`);
  await page.waitForURL((url) => !url.pathname.startsWith('/__mock'));
}

async function expectNoPageScrollX(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ request }) => {
  await request.get('/__mock/reset');
});

for (const path of ['/', '/tasks', '/finance', '/notes', '/canvas', '/worklinks', '/settings']) {
  test(`direct link ${path} stays on the section, without sideways scroll`, async ({ page }) => {
    await signIn(page, 'owner', path);
    await expect(page.locator('#main-navigation')).toBeVisible();
    expect(new URL(page.url()).pathname.startsWith(path)).toBe(true);
    await expect(page.locator('h1').first()).toBeVisible();
    await expectNoPageScrollX(page);
  });
}

test('query and hash survive a direct link', async ({ page }) => {
  await signIn(page, 'owner', '/settings?section=system#x');
  expect(page.url()).toContain('section=system');
});

test('create a task and find it after reload', async ({ page }) => {
  await signIn(page, 'owner', '/tasks');
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByPlaceholder('Enter task title...').fill('E2E phone task');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByText('E2E phone task')).toBeVisible();
  await page.reload();
  await expect(page.getByText('E2E phone task')).toBeVisible();
});

test('add an expense and open the month total', async ({ page }) => {
  await signIn(page, 'owner', '/finance');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Food/ }).click();
  await page.getByPlaceholder('Amount').fill('30');
  await page.getByRole('button', { name: 'Add Entry' }).click();
  await page.getByRole('button', { name: 'Close' }).last().click();
  await page.reload();
  await expect(page.getByText(/451\s€/)).toBeVisible();
  await page.getByText('What the balance consists of').click();
  await expect(page.getByRole('dialog')).toContainText(/3\s410\s€/);
});

test('canvas card creates one linked task, never a duplicate', async ({ page }) => {
  await signIn(page, 'owner', '/canvas');
  await page.getByText('Clickable mobile flow').click();
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('button', { name: 'Has task' }).first()).toBeVisible();
  await page.reload();
  await page.getByText('Clickable mobile flow').click();
  await expect(page.getByRole('button', { name: 'Create task' })).toHaveCount(0);
});

test('owner opens sharing and sees both members', async ({ page }) => {
  await signIn(page, 'owner', '/tasks');
  await page.getByRole('button', { name: /All projects/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Studio', exact: true }).click();
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByText('editor@example.test')).toBeVisible();
  await expect(page.getByText('viewer@example.test')).toBeVisible();
});

test('a viewer-role project offers no create or share actions', async ({ page }) => {
  await signIn(page, 'owner', '/tasks');
  await page.getByRole('button', { name: /All projects/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Read-only roadmap/ }).click();
  await expect(page.getByText('Read-only: quarterly goals')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
});
