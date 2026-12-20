import { test } from "node:test";
import assert from "node:assert";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildBugReport,
  formatBugReport,
  generateBugReport,
  parseExpectedActual,
  triageFor,
} from "../src/bug-report.js";
import { parseArgs } from "../src/bug-report-cli.js";
import { extractFailures, slugify, writeBugReports } from "../src/failed-to-bugs.js";

test("assertion failure with HTTP 500 is Critical / Highest for product team", () => {
  const r = buildBugReport({
    title: "valid login redirects to inventory",
    error: "expect(received).toBe(expected)\nExpected: 200\nReceived: 500",
  });
  assert.equal(r.category, "bug");
  assert.equal(r.severity, "Critical");
  assert.equal(r.priority, "Highest");
  assert.equal(r.suggestedAssignee, "product-team");
  assert.match(r.summary, /^\[Bug\] valid login/);
});

test("plain assertion mismatch is Major / High", () => {
  const r = buildBugReport({
    title: "cart badge shows item count",
    error: "expect(received).toContain(expected) // expected '2' received '0'",
  });
  assert.equal(r.severity, "Major");
  assert.equal(r.priority, "High");
});

test("locator failure is Minor automation debt, not a product bug", () => {
  const r = buildBugReport({
    title: "login button click",
    error: "waiting for locator('[data-test=login-button]')",
  });
  assert.equal(r.category, "locator");
  assert.equal(r.severity, "Minor");
  assert.equal(r.priority, "Medium");
  assert.equal(r.suggestedAssignee, "qa-automation");
  assert.match(r.summary, /^\[Automation\]/);
});

test("environment failure goes to devops with Major severity", () => {
  const t = triageFor("environment", "net::ERR_CONNECTION_REFUSED", "home page");
  assert.equal(t.severity, "Major");
  assert.equal(t.suggestedAssignee, "devops-environment");
});

test("flaky failure is labelled flaky-test for QA", () => {
  const r = buildBugReport({ title: "checkout", error: "element is not stable - retrying" });
  assert.equal(r.category, "flaky");
  assert.ok(r.labels.includes("flaky-test"));
  assert.equal(r.suggestedAssignee, "qa-automation");
});

test("expected vs actual are parsed from the assertion error", () => {
  const { expected, actual } = parseExpectedActual("Expected: 200\nReceived: 500");
  assert.equal(expected, "Expected: 200");
  assert.equal(actual, "Received: 500");
  const r = buildBugReport({ title: "api", error: "Expected: 200\nReceived: 500" });
  assert.equal(r.expected, "Expected: 200");
  assert.equal(r.actual, "Received: 500");
});

test("custom steps, url, browser and screenshot are carried into the report", () => {
  const r = buildBugReport({
    title: "locked user sees error",
    error: "expect(received).toContain(expected)",
    url: "https://www.saucedemo.com",
    browser: "firefox",
    steps: ["Open login page", "Enter locked_out_user", "Click Login"],
    screenshotPath: "test-results/locked.png",
  });
  assert.deepEqual(r.stepsToReproduce, ["Open login page", "Enter locked_out_user", "Click Login"]);
  assert.equal(r.environment.browser, "firefox");
  assert.equal(r.environment.url, "https://www.saucedemo.com");
  assert.equal(r.screenshotPath, "test-results/locked.png");
});

test("markdown contains every Jira section", () => {
  const md = formatBugReport(
    buildBugReport({ title: "valid login", error: "Expected: 200\nReceived: 500" })
  );
  for (const section of [
    "## Environment",
    "## Steps to Reproduce",
    "## Expected Result",
    "## Actual Result",
    "## Error Details",
    "## Suggested Action",
    "## Attachments",
    "| Severity | Critical |",
    "| Suggested assignee | product-team |",
  ]) {
    assert.ok(md.includes(section), `missing: ${section}`);
  }
});

test("generateBugReport works rule-based without an AI key", async () => {
  const { report, markdown } = await generateBugReport(
    { title: "valid login", error: "Expected: 200\nReceived: 500" },
    { env: {} }
  );
  assert.equal(report.rootCause, null);
  assert.match(report.source, /rule-based/);
  assert.ok(markdown.includes("## Steps to Reproduce"));
});

test("AI polish updates summary and root cause when a key is present", async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: "Login API returns 500 for valid credentials",
              rootCause: "Auth service throws on valid login. Backend team should check the auth logs.",
            }),
          },
        },
      ],
    }),
  });
  const { report } = await generateBugReport(
    { title: "valid login", error: "Expected: 200\nReceived: 500" },
    { env: { GROQ_API_KEY: "k" }, fetchFn: fakeFetch }
  );
  assert.equal(report.summary, "[Bug] Login API returns 500 for valid credentials");
  assert.match(report.rootCause, /Backend team/);
  assert.match(report.source, /ai-polished \(groq\)/);
});

test("CLI parseArgs reads flags", () => {
  const args = parseArgs(["--title", "login", "--error", "boom", "--url", "https://x.test"]);
  assert.equal(args.title, "login");
  assert.equal(args.error, "boom");
  assert.equal(args.url, "https://x.test");
});

const fixtureReport = {
  suites: [
    {
      title: "login.spec.js",
      specs: [
        {
          title: "valid login",
          file: "tests/e2e/login.spec.js",
          tests: [{ status: "expected", projectName: "chromium", results: [{ status: "passed" }] }],
        },
        {
          title: "locked user sees error",
          file: "tests/e2e/login.spec.js",
          tests: [
            {
              status: "unexpected",
              projectName: "chromium",
              results: [
                {
                  status: "failed",
                  error: { message: "expect(received).toContain(expected)\nExpected: 'locked out'\nReceived: ''" },
                  attachments: [{ name: "screenshot", contentType: "image/png", path: "test-results/locked.png" }],
                },
              ],
            },
          ],
        },
      ],
      suites: [
        {
          title: "api",
          specs: [
            {
              title: "create post returns 201",
              tests: [
                {
                  status: "unexpected",
                  projectName: "api",
                  results: [
                    {
                      status: "failed",
                      error: { message: "Expected: 201\nReceived: 500 at https://jsonplaceholder.typicode.com/posts" },
                    },
                  ],
                },
              ],
            },
            {
              title: "flaky checkout",
              tests: [{ status: "flaky", projectName: "chromium", results: [{ status: "failed" }, { status: "passed" }] }],
            },
            {
              title: "skipped promo",
              tests: [{ status: "skipped", projectName: "chromium", results: [] }],
            },
          ],
        },
      ],
    },
  ],
};

test("extractFailures finds only unexpected failures, with screenshot and url", () => {
  const failures = extractFailures(fixtureReport);
  assert.equal(failures.length, 2);
  assert.equal(failures[0].title, "locked user sees error");
  assert.equal(failures[0].screenshotPath, "test-results/locked.png");
  assert.equal(failures[0].browser, "chromium");
  assert.deepEqual(failures[1].suitePath, ["login.spec.js", "api"]);
  assert.equal(failures[1].url, "https://jsonplaceholder.typicode.com/posts");
});

test("writeBugReports writes one markdown file per failure", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bugs-"));
  const written = await writeBugReports(fixtureReport, dir, { env: {} });
  assert.equal(written.length, 2);
  assert.equal(readdirSync(dir).length, 2);
  assert.match(written[0].path, /bug-001-locked-user-sees-error\.md$/);
  const content = readFileSync(written[1].path, "utf8");
  assert.ok(content.includes("## Steps to Reproduce"));
  assert.ok(content.includes("| Severity | Critical |")); // HTTP 500
});

test("slugify makes safe file names", () => {
  assert.equal(slugify("Valid Login: redirects!"), "valid-login-redirects");
  assert.equal(slugify(""), "failed-test");
});
