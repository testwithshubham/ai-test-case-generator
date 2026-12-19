import { BasePage } from "./BasePage.js";

/**
 * LoginPage — Page Object for https://www.saucedemo.com
 * Locators carry hints so self-healing can recover if the
 * primary selector changes.
 */
export class LoginPage extends BasePage {
  constructor(page) {
    super(page);
    this.username = '[data-test="username"]';
    this.password = '[data-test="password"]';
    this.loginButton = '[data-test="login-button"]';
    this.errorMessage = '[data-test="error"]';
    this.inventoryTitle = ".title";
  }

  async open() {
    await this.goto("/");
  }

  async login(username, password) {
    await this.fill(this.username, username, {
      testId: "username",
      placeholder: "Username",
      role: "textbox",
      name: "Username",
    });
    await this.fill(this.password, password, {
      testId: "password",
      placeholder: "Password",
      role: "textbox",
      name: "Password",
    });
    await this.click(this.loginButton, {
      testId: "login-button",
      role: "button",
      name: "Login",
      text: "Login",
    });
  }

  async errorText() {
    return this.textOf(this.errorMessage, { testId: "error" });
  }

  async isLoggedIn() {
    return this.isVisible(this.inventoryTitle, { text: "Products" });
  }
}
