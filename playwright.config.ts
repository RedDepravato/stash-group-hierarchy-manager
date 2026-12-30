import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const local = !process.env.CI && existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/stash.ts",
  // each worker has its own Stash, reset before each test
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    viewport: { width: 1400, height: 1000 },
    actionTimeout: 15_000,
    screenshot: process.env.CI ? "only-on-failure" : "off",
    trace: process.env.CI ? "retain-on-failure" : "off",
    launchOptions: { executablePath: local },
  },
});
