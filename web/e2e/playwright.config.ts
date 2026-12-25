import { defineConfig } from '@playwright/test';

import type { PageOptions } from './search.spec.ts';

const sizes = [
  [360, 800],
  [390, 844],
  [1440, 900],
] as const;

export default defineConfig<PageOptions>({
  testDir: '.',
  outputDir: '../test-results',
  forbidOnly: true,
  fullyParallel: true,
  workers: process.env['E2E_WORKERS'] ? Number(process.env['E2E_WORKERS']) : 2,
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8891', screenshot: 'only-on-failure' },
  projects: (['en', 'es'] as const).flatMap((language) =>
    (['light', 'dark'] as const).flatMap((colorScheme) =>
      sizes.map(([width, height]) => ({
        name: `${language}-${colorScheme}-${width}x${height}`,
        use: {
          language,
          colorScheme,
          viewport: { width, height },
          isMobile: width < 500,
          hasTouch: width < 500,
        },
      })),
    ),
  ),
  webServer: {
    command: 'node server.mjs',
    url: 'http://127.0.0.1:8891/en',
    reuseExistingServer: false,
  },
});
