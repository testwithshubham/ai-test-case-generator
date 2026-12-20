#!/usr/bin/env node
/**
 * CLI: generate a Jira-style bug report from a failed test.
 *
 * Usage:
 *   node src/bug-report-cli.js --title "valid login" \
 *     --error "expect(received).toBe(expected) // expected 200 received 500" \
 *     --url https://www.saucedemo.com --browser chromium \
 *     --steps "Open login page; Enter valid credentials; Click Login"
 *
 * Writes output/bug-report.md and prints it. With GROQ_API_KEY /
 * GEMINI_API_KEY / OPENAI_API_KEY set, AI polishes the summary and
 * adds a likely root cause; without a key it is fully rule-based.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { generateBugReport } from "./bug-report.js";

const FLAGS = ["title", "error", "url", "browser", "steps", "expected", "actual", "screenshot", "out"];

export function parseArgs(argv = []) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    if (key === "help") args.help = true;
    else if (FLAGS.includes(key)) args[key] = argv[++i] ?? "";
  }
  return args;
}

const HELP = `Usage: node src/bug-report-cli.js --title "..." --error "..." [options]
Options:
  --url <url>            Page/API URL where it failed
  --browser <name>       Browser/project name (default: Chromium)
  --steps "a; b; c"      Steps to reproduce, semicolon-separated
  --expected "..."       Expected result (else derived from error)
  --actual "..."         Actual result (else derived from error)
  --screenshot <path>    Screenshot attachment path
  --out <path>           Output file (default: output/bug-report.md)`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    process.exit(0);
  }

  const { report, markdown } = await generateBugReport({
    title: args.title || "demo: valid login redirects to inventory",
    error:
      args.error ||
      "Error: expect(received).toBe(expected) // Object.is equality\nExpected: 200\nReceived: 500",
    url: args.url,
    browser: args.browser,
    steps: args.steps,
    expected: args.expected,
    actual: args.actual,
    screenshotPath: args.screenshot,
  });

  const out = args.out || "output/bug-report.md";
  mkdirSync(out.includes("/") ? out.slice(0, out.lastIndexOf("/")) : ".", { recursive: true });
  writeFileSync(out, markdown);

  console.log(markdown);
  console.log(`Saved: ${out}  (severity: ${report.severity}, priority: ${report.priority}, assignee: ${report.suggestedAssignee})`);
}
