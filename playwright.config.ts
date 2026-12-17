import { defineConfig } from '@playwright/test';

// G5 matrix (§6): Chrome and Edge at 1280×720 and 1920×1080, against the
// BUILT game served by `npm run preview` (started automatically unless a
// preview server is already listening on the port).
export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'npm run preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'chrome-1280x720', use: { channel: 'chrome', viewport: { width: 1280, height: 720 } } },
    { name: 'chrome-1920x1080', use: { channel: 'chrome', viewport: { width: 1920, height: 1080 } } },
    { name: 'edge-1280x720', use: { channel: 'msedge', viewport: { width: 1280, height: 720 } } },
    { name: 'edge-1920x1080', use: { channel: 'msedge', viewport: { width: 1920, height: 1080 } } },
  ],
});
