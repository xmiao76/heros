import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4173" },
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    { name: "chrome-1280", use: { channel: "chrome", viewport: { width: 1280, height: 720 } } },
    { name: "chrome-1920", use: { channel: "chrome", viewport: { width: 1920, height: 1080 } } },
    { name: "edge-1280", use: { channel: "msedge", viewport: { width: 1280, height: 720 } } },
    { name: "edge-1920", use: { channel: "msedge", viewport: { width: 1920, height: 1080 } } },
  ],
});
