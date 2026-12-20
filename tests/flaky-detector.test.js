import { test } from "node:test";
import assert from "node:assert";
import {
  analyzeFlakiness,
  formatFlakyMarkdown,
  formatFlakyTable,
  normalizeStatus,
} from "../src/flaky-detector.js";
import { demoHistory, parseArgs } from "../src/flaky-cli.js";

const run = (title, status, error) => [{ title, status, error }];

test("normalizeStatus maps Playwright and simplified spellings", () => {
  assert.equal(normalizeStatus("expected"), "pass");
  assert.equal(normalizeStatus("passed"), "pass");
  assert.equal(normalizeStatus("unexpected"), "fail");
  assert.equal(normalizeStatus("failed"), "fail");
  assert.equal(normalizeStatus("flaky"), "flaky");
  assert.equal(normalizeStatus("skipped"), "skipped");
});

test("mixed pass/fail across runs is flaky with fail-rate score", () => {
  const { tests, summary } = analyzeFlakiness([
    run("login works", "passed"),
    run("login works", "failed"),
    run("login works", "passed"),
    run("login works", "passed"),
  ]);
  assert.equal(tests[0].classification, "flaky");
  assert.equal(tests[0].runs, 4);
  assert.equal(tests[0].passes, 3);
  assert.equal(tests[0].fails, 1);
  assert.equal(tests[0].flakinessScore, 0.25);
  assert.equal(summary.flaky, 1);
  assert.match(tests[0].recommendation, /investigate/i);
});

test("high flakiness score recommends quarantine", () => {
  const { tests } = analyzeFlakiness([
    run("search filters", "passed"),
    run("search filters", "failed", "waiting for locator('#results')"),
    run("search filters", "failed", "waiting for locator('#results')"),
    run("search filters", "passed"),
  ]);
  assert.equal(tests[0].classification, "flaky");
  assert.equal(tests[0].flakinessScore, 0.5);
  assert.match(tests[0].recommendation, /quarantine/i);
  assert.match(tests[0].recommendation, /locator/i);
});

test("always failing is stable-fail, never quarantined", () => {
  const { tests } = analyzeFlakiness([
    run("checkout total", "failed"),
    run("checkout total", "failed"),
    run("checkout total", "failed"),
  ]);
  assert.equal(tests[0].classification, "stable-fail");
  assert.equal(tests[0].flakinessScore, 0);
  assert.match(tests[0].recommendation, /do not quarantine/i);
});

test("always passing is stable-pass; skipped runs are ignored", () => {
  const { tests } = analyzeFlakiness([
    run("home loads", "passed"),
    run("home loads", "skipped"),
    run("home loads", "expected"),
  ]);
  assert.equal(tests[0].classification, "stable-pass");
  assert.equal(tests[0].runs, 2);
  assert.equal(tests[0].skipped, 1);
});

test("a Playwright flaky status (fail then pass on retry) counts as flaky", () => {
  const { tests } = analyzeFlakiness([
    run("cart badge", "passed"),
    run("cart badge", "flaky"),
  ]);
  assert.equal(tests[0].classification, "flaky");
  assert.equal(tests[0].flakyRuns, 1);
  assert.equal(tests[0].flakinessScore, 0.5);
});

test("parses Playwright JSON reports with suite paths and errors", () => {
  const report = (status, message) => ({
    suites: [
      {
        title: "Login",
        specs: [
          {
            title: "locked out user cannot log in",
            tests: [
              {
                status,
                results: message ? [{ errors: [{ message }] }] : [{}],
              },
            ],
          },
        ],
      },
    ],
  });
  const { tests } = analyzeFlakiness([
    report("expected"),
    report("unexpected", "waiting for locator('[data-test=error]')"),
    report("expected"),
  ]);
  assert.equal(tests[0].title, "Login > locked out user cannot log in");
  assert.equal(tests[0].classification, "flaky");
  assert.match(tests[0].lastError, /locator/);
});

test("flaky tests sort before stable-fail and stable-pass", () => {
  const { tests, summary } = analyzeFlakiness([
    [
      { title: "a stable pass", status: "passed" },
      { title: "b stable fail", status: "failed" },
      { title: "c flaky", status: "passed" },
    ],
    [
      { title: "a stable pass", status: "passed" },
      { title: "b stable fail", status: "failed" },
      { title: "c flaky", status: "failed" },
    ],
  ]);
  assert.deepEqual(
    tests.map((t) => t.classification),
    ["flaky", "stable-fail", "stable-pass"],
  );
  assert.equal(summary.totalTests, 3);
  assert.equal(summary.observations, 6);
});

test("table and markdown reports contain classifications and actions", () => {
  const analysis = analyzeFlakiness(demoHistory());
  const table = formatFlakyTable(analysis);
  assert.match(table, /Flaky Test Report/);
  assert.match(table, /locked out user/);
  assert.match(table, /Recommended actions/);
  const md = formatFlakyMarkdown(analysis);
  assert.match(md, /\| Classification \|/);
  assert.match(md, /stable-fail/);
});

test("demo history shows one of each classification", () => {
  const { summary } = analyzeFlakiness(demoHistory());
  assert.equal(summary.flaky, 1);
  assert.equal(summary.stableFail, 1);
  assert.equal(summary.stablePass, 2);
});

test("CLI parseArgs handles files and flags", () => {
  const args = parseArgs(["--fail-on-flaky", "run1.json", "run2.json"]);
  assert.deepEqual(args.files, ["run1.json", "run2.json"]);
  assert.equal(args.failOnFlaky, true);
  assert.equal(parseArgs(["--demo"]).demo, true);
});
