import { defineConfig } from '@playwright/test';

/**
 * Browser checks of the built single-file app (run `npm run test:e2e`, which
 * builds first). Pages load straight from dist/index.html over file://, the
 * same way an offline user would open it.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  timeout: 30_000,
  use: { trace: 'off' },
  projects: [
    {
      name: 'phone',
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
    },
  ],
});
