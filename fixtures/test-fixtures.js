import { test as base, expect } from "@playwright/test";
import { LoginPage } from "../pages/LoginPage.js";
import { users } from "../utils/test-data.js";

/**
 * Custom fixtures: page objects are injected into tests,
 * so specs stay declarative.
 *
 * Usage:
 *   import { test, expect } from "../../fixtures/test-fixtures.js";
 *   test("login", async ({ loginPage }) => { ... });
 */
export const test = base.extend({
  loginPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await loginPage.open();
    await use(loginPage);
  },

  /** A page that is already logged in as the standard user. */
  loggedInPage: async ({ page }, use) => {
    const loginPage = new LoginPage(page);
    await loginPage.open();
    await loginPage.login(users.standard.username, users.standard.password);
    await use(page);
  },
});

export { expect };
