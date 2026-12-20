import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  formatPriorities,
  keywordsOf,
  prioritizeTests,
  scanInventory,
  scoreTests,
  suggestedCommand,
} from "../src/test-prioritizer.js";
import { parseArgs } from "../src/prioritize-cli.js";

const inventory = [
  {
    file: "tests/e2e/login.spec.js",
    type: "spec",
    area: "e2e",
    titles: ["positive: standard user can log in", "negative: wrong password shows an error"],
    keywords: ["login", "positive", "standard", "user", "negative", "wrong", "password", "error"],
    content: 'import { test } from "../../fixtures/test-fixtures.js";',
  },
  {
    file: "tests/api/posts.api.spec.js",
    type: "spec",
    area: "api",
    titles: ["GET /posts returns a list of posts"],
    keywords: ["posts", "api", "get", "returns", "list"],
    content: "",
  },
  {
    file: "tests/api/contract.api.spec.js",
    type: "spec",
    area: "api",
    titles: ["GET /users/1 satisfies the nested user contract"],
    keywords: ["contract", "api", "users", "nested"],
    content: 'import { validateContract } from "../../src/contract-validator.js";',
  },
  {
    file: "tests/visual/homepage.visual.spec.js",
    type: "spec",
    area: "visual",
    titles: ["login page matches baseline"],
    keywords: ["homepage", "visual", "login", "matches", "baseline"],
    content: "",
  },
  {
    file: "tests/generator.test.js",
    type: "unit",
    area: "unit",
    titles: ["demo mode generates cases"],
    keywords: ["generator", "demo", "mode", "generates", "cases"],
    content: 'import { generateDemo } from "../src/generator.js";',
  },
];

test("keywordsOf splits camelCase and drops stop words", () => {
  assert.deepEqual(keywordsOf("pages/LoginPage.js"), ["login"]);
  assert.ok(keywordsOf("src/contract-validator.js").includes("contract"));
});

test("login page change ranks login e2e first, visual also affected", () => {
  const ranked = scoreTests(["pages/LoginPage.js"], inventory).filter((t) => t.score > 0);
  assert.equal(ranked[0].file, "tests/e2e/login.spec.js");
  assert.ok(ranked.some((t) => t.file === "tests/visual/homepage.visual.spec.js"));
  assert.ok(!ranked.some((t) => t.file === "tests/api/posts.api.spec.js"));
  assert.match(ranked[0].reasons.join(" "), /login/i);
});

test("generator change points at its unit test", () => {
  const ranked = scoreTests(["src/generator.js"], inventory).filter((t) => t.score > 0);
  assert.equal(ranked[0].file, "tests/generator.test.js");
  assert.match(ranked[0].reasons.join(" "), /unit test|references/);
});

test("contract validator change ranks contract spec above other api tests", () => {
  const ranked = scoreTests(["src/contract-validator.js"], inventory).filter((t) => t.score > 0);
  assert.equal(ranked[0].file, "tests/api/contract.api.spec.js");
  const posts = ranked.find((t) => t.file === "tests/api/posts.api.spec.js");
  assert.ok(posts && posts.score < ranked[0].score);
});

test("shared BasePage change affects e2e + visual, not api/unit", () => {
  const ranked = scoreTests(["pages/BasePage.js"], inventory).filter((t) => t.score > 0);
  const files = ranked.map((t) => t.file);
  assert.ok(files.includes("tests/e2e/login.spec.js"));
  assert.ok(files.includes("tests/visual/homepage.visual.spec.js"));
  assert.ok(!files.includes("tests/api/posts.api.spec.js"));
  assert.ok(!files.includes("tests/generator.test.js"));
});

test("changed test file itself ranks first", () => {
  const ranked = scoreTests(["tests/api/posts.api.spec.js"], inventory);
  assert.equal(ranked[0].file, "tests/api/posts.api.spec.js");
  assert.match(ranked[0].reasons.join(" "), /itself/);
});

test("suggestedCommand combines unit and playwright runs; full suite when nothing matches", async () => {
  const result = await prioritizeTests(
    ["pages/LoginPage.js", "src/generator.js"],
    inventory,
    { env: {} },
  );
  assert.equal(result.source, "rules");
  assert.match(result.command, /node --test tests\/generator\.test\.js/);
  assert.match(result.command, /npx playwright test .*login\.spec\.js/);
  assert.equal(suggestedCommand([]), "npx playwright test && npm test");
});

test("AI re-ranking reorders candidates and adds reasons (mocked fetch)", async () => {
  const fetchFn = async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify([
              { file: "tests/visual/homepage.visual.spec.js", reason: "login UI changed" },
              { file: "tests/e2e/login.spec.js", reason: "login flow" },
            ]),
          },
        },
      ],
    }),
  });
  const result = await prioritizeTests(["pages/LoginPage.js"], inventory, {
    env: { GROQ_API_KEY: "test-key" },
    fetchFn,
  });
  assert.match(result.source, /ai \(groq\)/);
  assert.equal(result.ranked[0].file, "tests/visual/homepage.visual.spec.js");
  assert.match(result.ranked[0].reasons[0], /AI: login UI changed/);
});

test("AI failure falls back to rule ranking", async () => {
  const result = await prioritizeTests(["pages/LoginPage.js"], inventory, {
    env: { GROQ_API_KEY: "test-key" },
    fetchFn: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(result.source, "rules");
  assert.equal(result.ranked[0].file, "tests/e2e/login.spec.js");
});

test("scanInventory finds spec + unit files with titles and areas", () => {
  const root = mkdtempSync(join(tmpdir(), "prioritizer-"));
  mkdirSync(join(root, "tests", "e2e"), { recursive: true });
  mkdirSync(join(root, "tests", "api"), { recursive: true });
  writeFileSync(
    join(root, "tests", "e2e", "login.spec.js"),
    'test.describe("Login", () => { test("user can log in", async () => {}); });',
  );
  writeFileSync(
    join(root, "tests", "api", "posts.api.spec.js"),
    'test("GET /posts works", async () => {});',
  );
  writeFileSync(join(root, "tests", "generator.test.js"), 'test("demo", () => {});');
  const found = scanInventory(root);
  assert.equal(found.length, 3);
  const login = found.find((t) => t.file === "tests/e2e/login.spec.js");
  assert.equal(login.area, "e2e");
  assert.ok(login.titles.includes("user can log in"));
  assert.equal(found.find((t) => t.file === "tests/generator.test.js").type, "unit");
});

test("formatPriorities prints ranked list, reasons and command", async () => {
  const result = await prioritizeTests(["pages/LoginPage.js"], inventory, { env: {} });
  const text = formatPriorities(result, ["pages/LoginPage.js"]);
  assert.match(text, /Test Priorities/);
  assert.match(text, /1\. \[score \d+\] tests\/e2e\/login\.spec\.js/);
  assert.match(text, /Run these first:/);
});

test("CLI parseArgs splits --changed list", () => {
  assert.deepEqual(
    parseArgs(["--changed", "pages/LoginPage.js,src/generator.js"]).changed,
    ["pages/LoginPage.js", "src/generator.js"],
  );
  assert.deepEqual(parseArgs(["pages/LoginPage.js"]).changed, ["pages/LoginPage.js"]);
});
