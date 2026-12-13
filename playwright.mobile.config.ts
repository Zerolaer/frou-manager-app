import { defineConfig, devices } from '@playwright/test';

/**
 * Mobile web checks against the in-memory Supabase emulator (no real data).
 *   npx playwright test -c playwright.mobile.config.ts
 * WebKit here is not iPhone Safari: keyboard, safe areas and toolbars still need a device.
 */
const phone = (engine: 'chromium' | 'webkit', width: number, height: number) => ({
  name: `${engine}-${width}`,
  testIgnore: /desktop\.spec\.ts/,
  use: {
    ...devices[engine === 'webkit' ? 'iPhone 12' : 'Pixel 5'],
    viewport: { width, height },
  },
});

export default defineConfig({
  testDir: './e2e',
  // One shared in-memory database: tests reset it and must not run side by side.
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5199',
    locale: 'en-GB',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    ...(['chromium', 'webkit'] as const).flatMap((engine) => [
      phone(engine, 320, 640),
      phone(engine, 375, 812),
      phone(engine, 390, 844),
      phone(engine, 430, 932),
    ]),
    {
      name: 'desktop-smoke',
      testMatch: /desktop\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: 'npm run dev:mock',
    url: 'http://localhost:5199',
    reuseExistingServer: !process.env.CI,
  },
});
