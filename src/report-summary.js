#!/usr/bin/env node
/**
 * Allure-style summary from a Playwright JSON report.
 *
 * Usage: node src/report-summary.js test-results/results.json
 * Prints pass / fail / flaky / skipped counts and the slowest tests —
 * the first things you check after a CI run.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function collectSpecs(suites, out = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) out.push({ suite: suite.title, spec });
    collectSpecs(suite.suites, out);
  }
  return out;
}

/** Summarize a parsed Playwright JSON report object. */
export function summarizeResults(report) {
  const summary = { total: 0, passed: 0, failed: 0, flaky: 0, skipped: 0, durationMs: 0, slowest: [] };

  for (const { suite, spec } of collectSpecs(report?.suites)) {
    for (const test of spec.tests || []) {
      summary.total++;
      // Playwright test.status: expected | unexpected | flaky | skipped
      if (test.status === "expected") summary.passed++;
      else if (test.status === "flaky") summary.flaky++;
      else if (test.status === "skipped") summary.skipped++;
      else summary.failed++;

      const duration = Math.max(0, ...(test.results || []).map((r) => r.duration || 0));
      summary.durationMs += duration;
      summary.slowest.push({ title: spec.title, suite, status: test.status, durationMs: duration });
    }
  }

  summary.slowest.sort((a, b) => b.durationMs - a.durationMs);
  summary.slowest = summary.slowest.slice(0, 5);
  summary.passRate = summary.total
    ? Number((((summary.passed + summary.flaky) / summary.total) * 100).toFixed(1))
    : 0;
  return summary;
}

export function formatSummary(summary) {
  const lines = [
    "=== Test Report Summary ===",
    `Total:   ${summary.total}`,
    `Passed:  ${summary.passed}`,
    `Failed:  ${summary.failed}`,
    `Flaky:   ${summary.flaky}`,
    `Skipped: ${summary.skipped}`,
    `Pass rate: ${summary.passRate}%`,
    `Total test time: ${(summary.durationMs / 1000).toFixed(1)}s`,
  ];
  if (summary.slowest.length) {
    lines.push("", "Slowest tests:");
    for (const t of summary.slowest) {
      lines.push(`  ${(t.durationMs / 1000).toFixed(2)}s  [${t.status}] ${t.suite} > ${t.title}`);
    }
  }
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] || "test-results/results.json";
  try {
    const report = JSON.parse(readFileSync(file, "utf8"));
    console.log(formatSummary(summarizeResults(report)));
  } catch (err) {
    console.error(`Could not read Playwright JSON report "${file}": ${err.message}`);
    console.error("Run Playwright first (it writes test-results/results.json), then retry.");
    process.exit(1);
  }
}
