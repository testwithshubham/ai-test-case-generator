import { test } from "node:test";
import assert from "node:assert";
import { generateDemo, buildPrompt } from "../src/generator.js";
import { toPlaywrightSpec, toMarkdownTable } from "../src/playwright-export.js";

test("demo generator creates cases in all categories", () => {
  const cases = generateDemo("As a user, I want to reset my password so that I can login again");
  assert.ok(cases.length >= 8);
  const cats = new Set(cases.map((c) => c.category));
  for (const c of ["positive", "negative", "edge", "ui", "api"]) assert.ok(cats.has(c), c);
  assert.equal(cases[0].id, "TC-001");
});

test("prompt contains the story and JSON instruction", () => {
  const p = buildPrompt("As a user, I want to search products");
  assert.ok(p.includes("search products"));
  assert.ok(p.includes("JSON"));
});

test("playwright export produces a spec file", () => {
  const cases = generateDemo("As a user, I want to add items to cart");
  const spec = toPlaywrightSpec(cases, "cart story");
  assert.ok(spec.includes("@playwright/test"));
  assert.ok(spec.includes("TC-001"));
});

test("markdown export produces a table", () => {
  const md = toMarkdownTable(generateDemo("As a user, I want to checkout"), "checkout");
  assert.ok(md.includes("| TC-001 |"));
});
