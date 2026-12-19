import { healLocator } from "../src/self-healing.js";

/**
 * BasePage — common actions shared by all page objects.
 * Uses self-healing locators so a changed selector does not
 * immediately break the suite.
 */
export class BasePage {
  constructor(page) {
    this.page = page;
  }

  async goto(path = "/") {
    await this.page.goto(path);
  }

  /** Resolve a locator with self-healing fallbacks. */
  async healed(primary, hints = {}) {
    return healLocator(this.page, primary, hints);
  }

  async click(primary, hints = {}) {
    const locator = await this.healed(primary, hints);
    await locator.click();
  }

  async fill(primary, value, hints = {}) {
    const locator = await this.healed(primary, hints);
    await locator.fill(value);
  }

  async textOf(primary, hints = {}) {
    const locator = await this.healed(primary, hints);
    return (await locator.textContent())?.trim() ?? "";
  }

  async isVisible(primary, hints = {}) {
    try {
      const locator = await this.healed(primary, hints);
      return await locator.isVisible();
    } catch {
      return false;
    }
  }
}
