import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration — AI-Powered Test Automation Framework
 * Author: Shubham Gautam
 */
export default defineConfig({
  testDir: "./tests",
  testMatch: ["e2e/**/*.spec.js", "api/**/*.spec.js"],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["json", { outputFile: "test-results/results.json" }],
  ],
  use: {
    baseURL: process.env.BASE_URL || "https://www.saucedemo.com",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testMatch: ["e2e/**/*.spec.js"],
    },
    {
      name: "api",
      testMatch: ["api/**/*.spec.js"],
      use: { baseURL: "https://jsonplaceholder.typicode.com" },
    },
  ],
});
