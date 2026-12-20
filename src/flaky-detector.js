/**
 * Flaky Test Detector.
 *
 * Analyses run history — several Playwright JSON reports, or simplified
 * { title, status } runs — and classifies every test as:
 *   stable-pass | stable-fail | flaky
 * with a flakiness score and a recommended action.
 *
 * Why: a test that passes and fails on the same code destroys trust in
 * the whole suite — the team starts ignoring red builds, and then a
 * real regression slips through. The fix is not "re-run until green";
 * it is to measure flakiness across runs, quarantine the worst
 * offenders from the CI gate, and fix the root cause (usually a
 * locator or a timing wait — the failure analyzer says which).
 *
 * A consistently failing test is NOT flaky and must not be
 * quarantined: it is a real bug/regression until proven otherwise.
 */
import { classifyFailure } from "./failure-analyzer.js";

const PASS_STATUSES = new Set(["passed", "pass", "expected", "ok", "success"]);
const FAIL_STATUSES = new Set([
  "failed",
  "fail",
  "unexpected",
  "error",
  "timedout",
  "timed-out",
  "interrupted",
]);

/** Normalise any status spelling to pass | fail | flaky | skipped. */
export function normalizeStatus(status = "") {
  const s = String(status).trim().toLowerCase();
  if (PASS_STATUSES.has(s)) return "pass";
  if (FAIL_STATUSES.has(s)) return "fail";
  if (s === "flaky") return "flaky";
  if (s === "skipped" || s === "skip" || s === "pending") return "skipped";
  return "fail"; // unknown outcome: count it as a failure, never hide it
}

function collectSpecs(suites, trail, out) {
  for (const suite of suites || []) {
    const path = suite.title ? [...trail, suite.title] : trail;
    for (const spec of suite.specs || []) out.push({ trail: path, spec });
    collectSpecs(suite.suites, path, out);
  }
  return out;
}

/** Observations from one Playwright JSON report object. */
export function observationsFromReport(report) {
  const out = [];
  for (const { trail, spec } of collectSpecs(report?.suites, [], [])) {
    for (const test of spec.tests || []) {
      const error =
        (test.results || [])
          .flatMap((r) => r.errors || (r.error ? [r.error] : []))
          .map((e) => e.message || String(e))
          .join("\n") || undefined;
      out.push({
        title: [...trail, spec.title].filter(Boolean).join(" > "),
        status: normalizeStatus(test.status),
        error,
      });
    }
  }
  return out;
}

/**
 * Flatten run history into per-test observations.
 * Accepts a mix of:
 *   - Playwright JSON report objects ({ suites: [...] }) — one run each
 *   - arrays of simplified { title, status, error? } — one run each
 *   - flat simplified { title, status } items — one observation each
 */
export function collectObservations(history = []) {
  const out = [];
  for (const run of history || []) {
    if (Array.isArray(run)) {
      for (const item of run) {
        if (item?.title) {
          out.push({ title: item.title, status: normalizeStatus(item.status), error: item.error });
        }
      }
    } else if (run?.suites) {
      out.push(...observationsFromReport(run));
    } else if (run?.title) {
      out.push({ title: run.title, status: normalizeStatus(run.status), error: run.error });
    }
  }
  return out;
}

/** Recommended action for a classified test. */
export function recommendationFor(test) {
  if (test.classification === "stable-pass") {
    return "No action — keep in the CI gate.";
  }
  if (test.classification === "stable-fail") {
    return (
      "Consistently failing — treat as a real bug/regression, do not quarantine. " +
      "File a defect (npm run bug-report) and fix the product or the test expectation."
    );
  }
  // flaky
  const category = test.lastError
    ? classifyFailure(test.lastError, test.title).category
    : null;
  const rootCause =
    category === "locator"
      ? "Last failure looks like a locator break — fix the page-object selector (check the self-healing log) instead of adding retries."
      : category === "environment"
        ? "Last failure looks environmental — check test-data isolation, shared state and environment health."
        : "Likely timing — replace fixed waits with auto-waiting assertions and check animations/network idle.";
  const quarantine =
    test.flakinessScore >= 0.3
      ? "Quarantine from the CI gate now (test.fixme or a separate non-blocking job) and fix urgently."
      : "Keep in the gate for now, but investigate before it worsens.";
  const sample =
    test.runs < 3
      ? ` Only ${test.runs} run(s) of history — collect more runs before quarantining.`
      : "";
  return `${quarantine} ${rootCause}${sample}`;
}

/**
 * Analyse run history.
 * Returns { tests: [...], summary: {...} } with flaky tests first
 * (worst score first), then stable-fail, then stable-pass.
 *
 * flakinessScore = fail rate across runs when the outcome is mixed
 * (a Playwright "flaky" run — failed, then passed on retry — counts
 * as a failed run for the score); 0 for stable tests.
 */
export function analyzeFlakiness(history = []) {
  const byTitle = new Map();
  for (const obs of collectObservations(history)) {
    if (!byTitle.has(obs.title)) {
      byTitle.set(obs.title, {
        title: obs.title,
        runs: 0,
        passes: 0,
        fails: 0,
        flakyRuns: 0,
        skipped: 0,
        lastError: undefined,
      });
    }
    const t = byTitle.get(obs.title);
    if (obs.status === "skipped") {
      t.skipped++;
      continue;
    }
    t.runs++;
    if (obs.status === "pass") t.passes++;
    else if (obs.status === "flaky") t.flakyRuns++;
    else t.fails++;
    if (obs.error) t.lastError = obs.error;
  }

  const tests = [...byTitle.values()].map((t) => {
    const failedRuns = t.fails + t.flakyRuns;
    const mixed = t.flakyRuns > 0 || (t.passes > 0 && t.fails > 0);
    const classification = mixed
      ? "flaky"
      : t.fails > 0
        ? "stable-fail"
        : "stable-pass";
    const flakinessScore =
      classification === "flaky" && t.runs > 0
        ? Number((failedRuns / t.runs).toFixed(3))
        : 0;
    const test = { ...t, classification, flakinessScore };
    test.recommendation = recommendationFor(test);
    return test;
  });

  const rank = { flaky: 0, "stable-fail": 1, "stable-pass": 2 };
  tests.sort(
    (a, b) =>
      rank[a.classification] - rank[b.classification] ||
      b.flakinessScore - a.flakinessScore ||
      a.title.localeCompare(b.title),
  );

  const summary = {
    totalTests: tests.length,
    flaky: tests.filter((t) => t.classification === "flaky").length,
    stableFail: tests.filter((t) => t.classification === "stable-fail").length,
    stablePass: tests.filter((t) => t.classification === "stable-pass").length,
    observations: tests.reduce((sum, t) => sum + t.runs, 0),
  };
  return { tests, summary };
}

const pct = (score) => `${Math.round(score * 100)}%`;

/** Console table of the analysis. */
export function formatFlakyTable(analysis) {
  const { tests, summary } = analysis;
  const lines = [
    "=== Flaky Test Report ===",
    `Tests analysed: ${summary.totalTests} (${summary.observations} run observations)`,
    `Flaky: ${summary.flaky} · Stable-fail: ${summary.stableFail} · Stable-pass: ${summary.stablePass}`,
    "",
  ];
  if (!tests.length) {
    lines.push("No test results found in the supplied history.");
    return lines.join("\n");
  }
  const header = ["Classification", "Score", "Runs", "Pass", "Fail", "FlakyRuns", "Test"];
  const rows = tests.map((t) => [
    t.classification,
    t.classification === "flaky" ? pct(t.flakinessScore) : "-",
    String(t.runs),
    String(t.passes),
    String(t.fails),
    String(t.flakyRuns),
    t.title,
  ]);
  const widths = header.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length)),
  );
  const render = (cells) =>
    cells.map((c, i) => c.padEnd(widths[i])).join("  ").trimEnd();
  lines.push(render(header), render(widths.map((w) => "-".repeat(w))));
  for (const row of rows) lines.push(render(row));

  const actionNeeded = tests.filter((t) => t.classification !== "stable-pass");
  if (actionNeeded.length) {
    lines.push("", "Recommended actions:");
    for (const t of actionNeeded) lines.push(`  [${t.classification}] ${t.title}\n    -> ${t.recommendation}`);
  }
  return lines.join("\n");
}

/** Markdown version, for output/flaky-report.md / CI artifacts. */
export function formatFlakyMarkdown(analysis) {
  const { tests, summary } = analysis;
  const lines = [
    "# Flaky Test Report",
    "",
    `Tests analysed: **${summary.totalTests}** (${summary.observations} run observations) · ` +
      `Flaky: **${summary.flaky}** · Stable-fail: **${summary.stableFail}** · Stable-pass: **${summary.stablePass}**`,
    "",
    "| Classification | Flakiness | Runs | Pass | Fail | Flaky runs | Test |",
    "|---|---|---|---|---|---|---|",
    ...tests.map(
      (t) =>
        `| ${t.classification} | ${t.classification === "flaky" ? pct(t.flakinessScore) : "-"} | ${t.runs} | ${t.passes} | ${t.fails} | ${t.flakyRuns} | ${t.title} |`,
    ),
  ];
  const actionNeeded = tests.filter((t) => t.classification !== "stable-pass");
  if (actionNeeded.length) {
    lines.push("", "## Recommended actions", "");
    for (const t of actionNeeded) {
      lines.push(`- **[${t.classification}] ${t.title}** — ${t.recommendation}`);
    }
  }
  lines.push("", "_Generated by the Flaky Test Detector. Quarantine is a temporary measure: every quarantined test needs an owner and a fix, or it gets deleted._", "");
  return lines.join("\n");
}
