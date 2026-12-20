#!/usr/bin/env node
/**
 * CLI for the Flaky Test Detector.
 *
 * Usage:
 *   node src/flaky-cli.js run1.json run2.json run3.json
 *   npm run flaky -- test-results/results.json
 *   npm run flaky -- --demo            # synthetic history, try it out
 *   npm run flaky -- --fail-on-flaky run*.json   # exit 1 if any flaky (CI)
 *
 * Each file is one run: a Playwright JSON report, or a simplified
 * JSON array of { title, status }. Prints a table and writes
 * output/flaky-report.md.
 *
 * Tip: in CI, save each run's results.json as an artifact; feed the
 * last N runs here to see which tests actually flake.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeFlakiness,
  formatFlakyMarkdown,
  formatFlakyTable,
} from "./flaky-detector.js";

export function parseArgs(argv = []) {
  const args = { files: [], demo: false, failOnFlaky: false, out: "output/flaky-report.md" };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--demo") args.demo = true;
    else if (argv[i] === "--fail-on-flaky") args.failOnFlaky = true;
    else if (argv[i] === "--out") args.out = argv[++i] || args.out;
    else args.files.push(argv[i]);
  }
  return args;
}

/** Synthetic 5-run history so the tool can be tried without CI data. */
export function demoHistory() {
  const run = (login, locked, posts, contract) => [
    { title: "Login > positive: standard user can log in", status: login },
    {
      title: "Login > negative: locked out user cannot log in",
      status: locked,
      error:
        locked === "failed"
          ? "Timeout 5000ms exceeded waiting for locator('[data-test=error]')"
          : undefined,
    },
    { title: "Posts API > GET /posts returns a list of posts", status: posts },
    { title: "API contracts > GET /users/1 satisfies the nested user contract", status: contract },
  ];
  return [
    run("passed", "passed", "passed", "failed"),
    run("passed", "failed", "passed", "failed"),
    run("passed", "passed", "passed", "failed"),
    run("passed", "flaky", "passed", "failed"),
    run("passed", "failed", "passed", "failed"),
  ];
}

export function loadHistory(files) {
  return files.map((file) => JSON.parse(readFileSync(file, "utf8")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  let history;
  if (args.demo) {
    console.log("(demo mode — synthetic 5-run history, not real CI data)\n");
    history = demoHistory();
  } else {
    const files = args.files.length ? args.files : ["test-results/results.json"];
    try {
      history = loadHistory(files);
    } catch (err) {
      console.error(`Could not read run history: ${err.message}`);
      console.error("Pass one results JSON per run, or try: npm run flaky -- --demo");
      process.exit(1);
    }
  }

  const analysis = analyzeFlakiness(history);
  console.log(formatFlakyTable(analysis));
  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, formatFlakyMarkdown(analysis));
  console.log(`\nReport written to ${args.out}`);

  if (args.failOnFlaky && analysis.summary.flaky > 0) {
    console.error(`\n${analysis.summary.flaky} flaky test(s) found — failing as requested (--fail-on-flaky).`);
    process.exit(1);
  }
}
