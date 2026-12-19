import { test } from "node:test";
import assert from "node:assert";
import { classifyFailure, analyzeFailure } from "../src/failure-analyzer.js";

test("classifies locator failures", () => {
  const r = classifyFailure("waiting for locator('[data-test=login]')", "login");
  assert.equal(r.category, "locator");
});

test("classifies environment failures", () => {
  const r = classifyFailure("net::ERR_CONNECTION_REFUSED at https://app", "home");
  assert.equal(r.category, "environment");
});

test("classifies flaky timing failures", () => {
  const r = classifyFailure("element is not stable - retrying", "checkout");
  assert.equal(r.category, "flaky");
});

test("classifies assertion mismatches as bugs", () => {
  const r = classifyFailure("expect(received).toBe(expected) // expected 200 received 500", "api");
  assert.equal(r.category, "bug");
});

test("analyzeFailure works without an AI key", async () => {
  const r = await analyzeFailure("waiting for selector .btn", "t", { env: {} });
  assert.equal(r.category, "locator");
  assert.equal(r.aiExplanation, null);
  assert.ok(r.suggestedAction.length > 0);
});

test("analyzeFailure adds AI explanation when key present", async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: "Root cause: selector changed." } }] }),
  });
  const r = await analyzeFailure("waiting for selector .btn", "t", {
    env: { GROQ_API_KEY: "k" },
    fetchFn: fakeFetch,
  });
  assert.ok(r.aiExplanation.includes("selector changed"));
});
