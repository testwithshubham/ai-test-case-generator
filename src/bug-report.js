/**
 * AI Bug Report Generator.
 *
 * Turns a failed test result into a ready-to-file, Jira-style bug
 * report (object + Markdown): summary, severity, priority,
 * environment, steps to reproduce, expected vs actual, error
 * details and a suggested assignee label.
 *
 * Why: writing a good defect from a raw Playwright stack trace is
 * where QA time leaks. The failure analyzer already knows *what
 * kind* of failure this is (bug / flaky / environment / locator);
 * this module turns that verdict into a ticket a developer can act
 * on without asking follow-up questions.
 *
 * Works fully offline (rule-based). If a Groq / Gemini / OpenAI key
 * is present, AI additionally polishes the summary and writes a
 * likely root cause — it never invents steps or results.
 */
import { classifyFailure } from "./failure-analyzer.js";

const PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", env: "GROQ_API_KEY" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", env: "GEMINI_API_KEY" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_KEY" },
};

/** Strip ANSI colour codes Playwright embeds in error messages. */
export function stripAnsi(text = "") {
  return String(text).replace(/\u001b\[[0-9;]*m/g, "");
}

const CRITICAL_HINTS =
  /\b(500|internal server error|crash(ed)?|data loss|payment|checkout|security|unauthori[sz]ed access|login (is )?(broken|blocked|failing)|cannot log ?in)\b/i;
const COSMETIC_HINTS = /\b(visual|alignment|colou?r|spacing|typo|font|overlap|pixel)\b/i;

/**
 * Severity / priority / owner from the failure category.
 * A product bug is a defect; a locator break is automation debt —
 * filing both as "Major / developer" is how backlogs fill with noise.
 */
export function triageFor(category, errorText = "", title = "") {
  const text = `${title}\n${errorText}`;
  switch (category) {
    case "locator":
      return { severity: "Minor", priority: "Medium", suggestedAssignee: "qa-automation", labels: ["automation", "locator"] };
    case "flaky":
      return { severity: "Minor", priority: "Medium", suggestedAssignee: "qa-automation", labels: ["automation", "flaky-test"] };
    case "environment":
      return { severity: "Major", priority: "High", suggestedAssignee: "devops-environment", labels: ["environment", "test-infra"] };
    case "bug":
    default:
      if (CRITICAL_HINTS.test(text)) {
        return { severity: "Critical", priority: "Highest", suggestedAssignee: "product-team", labels: ["product-bug", "critical"] };
      }
      if (COSMETIC_HINTS.test(text)) {
        return { severity: "Minor", priority: "Low", suggestedAssignee: "frontend-team", labels: ["product-bug", "ui"] };
      }
      return { severity: "Major", priority: "High", suggestedAssignee: "product-team", labels: ["product-bug"] };
  }
}

function firstMeaningfulLine(errorText) {
  const line = stripAnsi(errorText)
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("at ") && !/^\d+\s*\|/.test(l));
  return (line || "Test failed").slice(0, 140);
}

/** Pull "expected X / received Y" out of an assertion error, if present. */
export function parseExpectedActual(errorText = "") {
  const text = stripAnsi(errorText);
  const expected = text.match(/expected[:\s]+(.+?)(?:\n|received|$)/i)?.[1]?.trim();
  const actual = text.match(/received[:\s]+(.+?)(?:\n|$)/i)?.[1]?.trim();
  return {
    expected: expected ? `Expected: ${expected}` : null,
    actual: actual ? `Received: ${actual}` : null,
  };
}

function defaultSteps({ title, url }) {
  const steps = [];
  steps.push(url ? `Open ${url}` : "Open the application under test");
  steps.push(`Run the automated test: "${title}"`);
  steps.push("Observe the failure described in Actual Result");
  return steps;
}

function defaultExpected(category, title) {
  if (category === "locator") return "The element is found and the test step completes.";
  if (category === "environment") return "The test environment is reachable and the test runs to completion.";
  if (category === "flaky") return "The test passes consistently on every run.";
  return `The behaviour verified by "${title}" works as specified.`;
}

function defaultActual(category, errorText) {
  const line = firstMeaningfulLine(errorText);
  if (category === "locator") return `The element could not be located: ${line}`;
  if (category === "environment") return `The environment was unreachable: ${line}`;
  if (category === "flaky") return `The test failed intermittently: ${line}`;
  return `The test failed with: ${line}`;
}

/**
 * Build a Jira-style bug report object from a failed test result.
 * Input: { title, error, steps?, url?, browser?, screenshotPath?,
 *          expected?, actual?, environment? }
 */
export function buildBugReport(input = {}) {
  const title = (input.title || "Untitled failing test").trim();
  const error = stripAnsi(input.error || "").trim();
  const classification = classifyFailure(error, title);
  const triage = triageFor(classification.category, error, title);
  const parsed = parseExpectedActual(error);

  const steps = Array.isArray(input.steps) && input.steps.length
    ? input.steps
    : typeof input.steps === "string" && input.steps.trim()
      ? input.steps.split(/\s*;\s*/).filter(Boolean)
      : defaultSteps({ title, url: input.url });

  const prefix = { bug: "[Bug]", locator: "[Automation]", flaky: "[Flaky]", environment: "[Environment]" }[
    classification.category
  ];

  return {
    summary: `${prefix} ${title} — ${firstMeaningfulLine(error)}`,
    title,
    category: classification.category,
    confidence: classification.confidence,
    severity: triage.severity,
    priority: triage.priority,
    suggestedAssignee: triage.suggestedAssignee,
    labels: triage.labels,
    environment: {
      browser: input.browser || "Chromium (Playwright)",
      url: input.url || "N/A",
      ...(input.environment || {}),
    },
    stepsToReproduce: steps,
    expected: input.expected || parsed.expected || defaultExpected(classification.category, title),
    actual: input.actual || parsed.actual || defaultActual(classification.category, error),
    errorDetails: error || "(no error text captured)",
    suggestedAction: classification.suggestedAction,
    rootCause: null,
    screenshotPath: input.screenshotPath || null,
    source: "rule-based (no AI key)",
  };
}

/** Render a bug report object as Jira-ready Markdown. */
export function formatBugReport(report) {
  const envLines = Object.entries(report.environment)
    .map(([k, v]) => `- **${k}:** ${v}`)
    .join("\n");
  const stepLines = report.stepsToReproduce.map((s, i) => `${i + 1}. ${s}`).join("\n");

  return [
    `# ${report.summary}`,
    "",
    "| Field | Value |",
    "|---|---|",
    `| Type | Bug |`,
    `| Severity | ${report.severity} |`,
    `| Priority | ${report.priority} |`,
    `| Failure category | ${report.category} (${report.confidence}) |`,
    `| Suggested assignee | ${report.suggestedAssignee} |`,
    `| Labels | ${report.labels.join(", ")} |`,
    "",
    "## Environment",
    envLines,
    "",
    "## Steps to Reproduce",
    stepLines,
    "",
    "## Expected Result",
    report.expected,
    "",
    "## Actual Result",
    report.actual,
    "",
    "## Error Details",
    "```",
    report.errorDetails,
    "```",
    "",
    "## Likely Root Cause",
    report.rootCause || "_Not analysed by AI (no key set) — see Suggested Action._",
    "",
    "## Suggested Action",
    report.suggestedAction,
    "",
    "## Attachments",
    report.screenshotPath ? `- Screenshot: \`${report.screenshotPath}\`` : "- (no screenshot captured)",
    "",
    `_Generated by AI Bug Report Generator (${report.source}) from failing test: "${report.title}"_`,
    "",
  ].join("\n");
}

/**
 * Ask AI (if a key is present) to polish the summary and add a likely
 * root cause. Returns null when no key / on any failure — the
 * rule-based report always stands on its own.
 */
export async function polishWithAI(report, options = {}) {
  const env = options.env ?? process.env;
  const entry = Object.entries(PROVIDERS).find(([, p]) => env[p.env]);
  if (!entry) return null;
  const [name, provider] = entry;
  const fetchFn = options.fetchFn ?? fetch;
  try {
    const res = await fetchFn(provider.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env[provider.env]}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL || provider.model,
        messages: [
          {
            role: "user",
            content:
              `You are a senior QA engineer writing a Jira bug report.\n` +
              `Failing test: ${report.title}\nCategory: ${report.category}\n` +
              `Error:\n${report.errorDetails.slice(0, 3000)}\n\n` +
              `Return ONLY JSON: {"summary": "one clear Jira summary line, max 120 chars, no prefix", ` +
              `"rootCause": "2-3 sentences: most likely root cause and who should fix it"}. ` +
              `Do not invent steps, data or results that are not in the error.`,
          },
        ],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.replace(/```json|```/g, "").trim();
    if (!text) return null;
    const parsed = JSON.parse(text);
    if (!parsed.summary && !parsed.rootCause) return null;
    return { ...parsed, provider: name };
  } catch {
    return null;
  }
}

/** Full pipeline: rule-based report + optional AI polish. */
export async function generateBugReport(input = {}, options = {}) {
  const report = buildBugReport(input);
  const polish = await polishWithAI(report, options);
  if (polish) {
    const prefix = report.summary.match(/^\[[^\]]+\]/)?.[0] || "[Bug]";
    if (polish.summary) report.summary = `${prefix} ${polish.summary.trim()}`;
    if (polish.rootCause) report.rootCause = polish.rootCause.trim();
    report.source = `ai-polished (${polish.provider})`;
  }
  return { report, markdown: formatBugReport(report) };
}
