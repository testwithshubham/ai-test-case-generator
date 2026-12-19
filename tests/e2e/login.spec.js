import { test, expect } from "../../fixtures/test-fixtures.js";
import { users } from "../../utils/test-data.js";

test.describe("Login — saucedemo.com", () => {
  test("positive: standard user can log in", async ({ loginPage, page }) => {
    await loginPage.login(users.standard.username, users.standard.password);
    await expect(page).toHaveURL(/inventory/);
    expect(await loginPage.isLoggedIn()).toBeTruthy();
  });

  test("negative: wrong password shows an error", async ({ loginPage }) => {
    await loginPage.login(users.invalid.username, users.invalid.password);
    expect(await loginPage.errorText()).toContain(
      "Username and password do not match"
    );
  });

  test("negative: locked out user cannot log in", async ({ loginPage }) => {
    await loginPage.login(users.lockedOut.username, users.lockedOut.password);
    expect(await loginPage.errorText()).toContain("locked out");
  });

  test("negative: empty credentials show validation error", async ({ loginPage }) => {
    await loginPage.login(users.empty.username, users.empty.password);
    expect(await loginPage.errorText()).toContain("Username is required");
  });
});
