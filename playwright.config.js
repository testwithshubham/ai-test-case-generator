import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration — AI-Powered Test Automation Framework
 * Author: Shubham Gautam
 *
 * Projects: chromium / firefox / webkit / mobile-chrome (E2E, cross-browser),
 * visual snapshots run under chromium, api (request-only, no browser).
 * CI runs chromium + api only (--project flags in the workflow) to keep
 * feedback fast; full cross-browser runs locally or on demand.
 */
export default defineConfig({
  testDir: "./tests",
  testMatch: ["e2e/**/*.spec.js", "api/**/*.spec.js", "visual/**/*.spec.js"],
  timeout: 30_000,
  expect: {
    timeout: 5_000,
    toHaveScreenshot: {
      // Tolerate tiny rendering noise; real layout changes exceed 1%.
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
    },
  },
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
      testMatch: ["e2e/**/*.spec.js", "visual/**/*.spec.js"],
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"] },
      testMatch: ["e2e/**/*.spec.js"],
    },
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      testMatch: ["e2e/**/*.spec.js"],
    },
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 5"] },
      testMatch: ["e2e/**/*.spec.js"],
    },
    {
      name: "api",
      testMatch: ["api/**/*.spec.js"],
      use: { baseURL: "https://jsonplaceholder.typicode.com" },
    },
  ],
});
