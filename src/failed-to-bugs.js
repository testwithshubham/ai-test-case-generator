#!/usr/bin/env node
/**
 * Failed tests -> bug reports.
 *
 * Reads a Playwright JSON report, finds every failed test, and
 * writes one Jira-style Markdown bug report per failure into
 * output/bugs/. Run it after a CI failure and the defects are
 * already written — review, paste into Jira, done.
 *
 * Usage: node src/failed-to-bugs.js [test-results/results.json] [output/bugs]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { generateBugReport, stripAnsi } from "./bug-report.js";

export function slugify(text = "") {
  return (
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "failed-test"
  );
}

function collectSpecs(suites, trail = [], out = []) {
  for (const suite of suites || []) {
    const path = suite.title ? [...trail, suite.title] : trail;
    for (const spec of suite.specs || []) out.push({ suitePath: path, spec });
    collectSpecs(suite.suites, path, out);
  }
  return out;
}

function errorTextOf(result) {
  const parts = [];
  if (result?.error?.message) parts.push(result.error.message);
  for (const err of result?.errors || []) {
    if (err?.message && err.message !== result?.error?.message) parts.push(err.message);
  }
  if (result?.error?.stack && !parts.join("\n").includes(result.error.stack.split("\n")[0])) {
    parts.push(result.error.stack);
  }
  return stripAnsi(parts.join("\n")).trim();
}

function screenshotOf(result) {
  const shot = (result?.attachments || []).find(
    (a) => a.name === "screenshot" || (a.contentType || "").startsWith("image/")
  );
  return shot?.path || null;
}

/**
 * Extract failed tests from a parsed Playwright JSON report.
 * A test counts as failed when Playwright marks it "unexpected"
 * (failed and not expected to). Flaky/skipped/passed are ignored —
 * they are not defects. Returns bug-report inputs.
 */
export function extractFailures(report) {
  const failures = [];
  for (const { suitePath, spec } of collectSpecs(report?.suites)) {
    for (const test of spec.tests || []) {
      if (test.status !== "unexpected") continue;
      // Last result is the final attempt (after retries).
      const result = (test.results || []).at(-1) || {};
      const error = errorTextOf(result);
      const url = error.match(/https?:\/\/[^\s'")]+/)?.[0];
      failures.push({
        title: spec.title,
        error: error || `Test failed with status "${result.status || "failed"}" (no error captured)`,
        browser: test.projectName || undefined,
        url,
        screenshotPath: screenshotOf(result),
        suitePath,
        file: spec.file,
      });
    }
  }
  return failures;
}

/** Generate a bug report object + Markdown for every failure. */
export async function bugReportsFromResults(report, options = {}) {
  const failures = extractFailures(report);
  const reports = [];
  for (const failure of failures) {
    const { report: bug, markdown } = await generateBugReport(
      {
        ...failure,
        environment: {
          suite: failure.suitePath.join(" > ") || "N/A",
          ...(failure.file ? { file: failure.file } : {}),
        },
      },
      options
    );
    reports.push({ failure, report: bug, markdown });
  }
  return reports;
}

/** Write one Markdown file per failure; returns [{ path, report }]. */
export async function writeBugReports(report, outDir = "output/bugs", options = {}) {
  const reports = await bugReportsFromResults(report, options);
  if (reports.length) mkdirSync(outDir, { recursive: true });
  return reports.map(({ report: bug, markdown }, i) => {
    const file = join(outDir, `bug-${String(i + 1).padStart(3, "0")}-${slugify(bug.title)}.md`);
    writeFileSync(file, markdown);
    return { path: file, report: bug };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] || "test-results/results.json";
  const outDir = process.argv[3] || "output/bugs";
  try {
    const report = JSON.parse(readFileSync(file, "utf8"));
    const written = await writeBugReports(report, outDir);
    if (!written.length) {
      console.log("No failed tests found — no bug reports to write. 🎉");
    } else {
      console.log(`Wrote ${written.length} bug report(s) to ${outDir}/:`);
      for (const { path, report: bug } of written) {
        console.log(`  [${bug.severity}/${bug.priority}] ${path} — ${bug.summary}`);
      }
    }
  } catch (err) {
    console.error(`Could not read Playwright JSON report "${file}": ${err.message}`);
    console.error("Run Playwright first (it writes test-results/results.json), then retry.");
    process.exit(1);
  }
}
