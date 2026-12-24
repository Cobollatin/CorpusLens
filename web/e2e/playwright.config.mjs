import { defineConfig } from '@playwright/test';

const sizes = [
  [360, 800],
  [390, 844],
  [1440, 900],
];
const projects = ['en', 'es'].flatMap((locale) =>
  ['light', 'dark'].flatMap((theme) =>
    sizes.map(([width, height]) => ({
      name: [locale, theme, width + 'x' + height].join('-'),
      metadata: { locale, theme },
      use: {
        browserName: 'chromium',
        viewport: { width, height },
        deviceScaleFactor: 1,
        colorScheme: theme,
        isMobile: width < 500,
        hasTouch: width < 500,
      },
    })),
  ),
);

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.mjs',
  outputDir: '../test-results',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8891', screenshot: 'only-on-failure' },
  projects,
  webServer: {
    command: 'node e2e/serve.mjs',
    cwd: '..',
    url: 'http://127.0.0.1:8891/',
    reuseExistingServer: false,
  },
});
