import { test } from "node:test";
import assert from "node:assert";
import { healLocator, healingLog } from "../src/self-healing.js";

/** Minimal fake Playwright page: a set of selectors that "exist". */
function fakePage(existing) {
  const make = (key) => ({
    key,
    count: async () => (existing.has(key) ? 1 : 0),
  });
  return {
    locator: (sel) => make(`css:${sel}`),
    getByTestId: (id) => make(`testid:${id}`),
    getByRole: (role, opts) => make(`role:${role}:${opts?.name ?? ""}`),
    getByPlaceholder: (p) => make(`placeholder:${p}`),
    getByText: (t) => make(`text:${t}`),
    content: async () => "<html><button id='new-login'>Login</button></html>",
  };
}

test("returns primary locator when it still matches", async () => {
  const page = fakePage(new Set(["css:#login"]));
  const loc = await healLocator(page, "#login", { text: "Login" });
  assert.equal(loc.key, "css:#login");
});

test("heals via test-id when primary breaks", async () => {
  const page = fakePage(new Set(["testid:login-button"]));
  const before = healingLog.length;
  const loc = await healLocator(page, "#old-login", { testId: "login-button" });
  assert.equal(loc.key, "testid:login-button");
  assert.equal(healingLog.length, before + 1);
  assert.equal(healingLog.at(-1).strategy, "test-id");
});

test("heals via role+name fallback", async () => {
  const page = fakePage(new Set(["role:button:Login"]));
  const loc = await healLocator(page, "#gone", { role: "button", name: "Login" });
  assert.equal(loc.key, "role:button:Login");
});

test("heals via AI suggestion when key present", async () => {
  const page = fakePage(new Set(["css:#new-login"]));
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "#new-login" } }] }),
  });
  const loc = await healLocator(page, "#old", {}, {
    env: { GROQ_API_KEY: "test-key" },
    fetchFn: fakeFetch,
  });
  assert.equal(loc.key, "css:#new-login");
  assert.equal(healingLog.at(-1).strategy, "ai");
});

test("throws when nothing matches and no AI key", async () => {
  const page = fakePage(new Set());
  await assert.rejects(
    () => healLocator(page, "#gone", { text: "Nope" }, { env: {} }),
    /Self-healing failed/
  );
});
