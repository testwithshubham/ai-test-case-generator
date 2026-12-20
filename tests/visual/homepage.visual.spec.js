import { test, expect } from "@playwright/test";

/**
 * Visual regression tests — catches UI changes functional tests miss
 * (layout shifts, broken CSS, overlapping elements).
 *
 * First run creates baseline snapshots:
 *   npx playwright test --project=chromium tests/visual --update-snapshots
 * Later runs compare against them; config allows maxDiffPixelRatio 1%
 * and disables animations so diffs are real changes, not timing noise.
 * Review snapshot diffs in the HTML report before updating baselines.
 */
test.describe("Visual regression — saucedemo.com", () => {
  test("login page matches baseline", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".login_logo")).toBeVisible();
    await expect(page).toHaveScreenshot("login-page.png", { fullPage: true });
  });

  test("login form matches baseline", async ({ page }) => {
    await page.goto("/");
    const form = page.locator(".login-box");
    await expect(form).toBeVisible();
    await expect(form).toHaveScreenshot("login-form.png");
  });

  test("error message state matches baseline", async ({ page }) => {
    await page.goto("/");
    await page.click("#login-button");
    await expect(page.locator('[data-test="error"]')).toBeVisible();
    await expect(page).toHaveScreenshot("login-error.png", { fullPage: true });
  });
});
