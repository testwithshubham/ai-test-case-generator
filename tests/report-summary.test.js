import { test } from "node:test";
import assert from "node:assert";
import { summarizeResults, formatSummary } from "../src/report-summary.js";

const fixtureReport = {
  suites: [
    {
      title: "login.spec.js",
      specs: [
        { title: "valid login", tests: [{ status: "expected", results: [{ duration: 1200 }] }] },
        { title: "wrong password", tests: [{ status: "expected", results: [{ duration: 800 }] }] },
        { title: "locked user", tests: [{ status: "unexpected", results: [{ duration: 5000 }] }] },
      ],
      suites: [
        {
          title: "nested suite",
          specs: [
            { title: "flaky checkout", tests: [{ status: "flaky", results: [{ duration: 3000 }, { duration: 2500 }] }] },
            { title: "skipped promo", tests: [{ status: "skipped", results: [{ duration: 0 }] }] },
          ],
        },
      ],
    },
  ],
};

test("counts pass, fail, flaky and skipped across nested suites", () => {
  const summary = summarizeResults(fixtureReport);
  assert.equal(summary.total, 5);
  assert.equal(summary.passed, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.flaky, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.passRate, 60);
});

test("slowest tests are sorted by duration descending", () => {
  const summary = summarizeResults(fixtureReport);
  assert.equal(summary.slowest[0].title, "locked user");
  assert.equal(summary.slowest[0].durationMs, 5000);
  assert.equal(summary.slowest[1].title, "flaky checkout");
});

test("empty report summarizes to zeros", () => {
  const summary = summarizeResults({ suites: [] });
  assert.equal(summary.total, 0);
  assert.equal(summary.passRate, 0);
});

test("formatted summary mentions counts and slowest test", () => {
  const text = formatSummary(summarizeResults(fixtureReport));
  assert.match(text, /Passed:\s+2/);
  assert.match(text, /Flaky:\s+1/);
  assert.match(text, /locked user/);
});
