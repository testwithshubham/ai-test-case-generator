/**
 * AI Test Prioritizer.
 *
 * Given the files that changed (e.g. pages/LoginPage.js,
 * src/generator.js), ranks which tests to run first so a developer
 * gets the most relevant feedback in the first minutes instead of
 * waiting for the full suite.
 *
 * How it scores (rules first, deterministic and free):
 *   - the changed file IS a test file          -> run it first
 *   - a test imports/references the changed module (real dependency)
 *   - a unit test named after the changed module (generator.js ->
 *     generator.test.js)
 *   - keyword/area mapping: login/auth changes -> login specs,
 *     api/contract changes -> api specs, visual/css -> visual specs,
 *     page-object/fixture/config changes -> broad e2e impact
 *   - keyword overlap between the changed path and test titles
 *
 * If a Groq / Gemini / OpenAI key is present, AI re-ranks the
 * rule-scored candidates with a reason per test. Without a key (or
 * if AI fails) the rule ranking stands on its own — same
 * rules-before-AI pattern as the failure analyzer and bug reports.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";

const PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", env: "GROQ_API_KEY" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", env: "GEMINI_API_KEY" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_KEY" },
};

const STOP_WORDS = new Set([
  "js", "spec", "test", "tests", "src", "the", "a", "an", "and", "or",
  "to", "of", "in", "on", "with", "page", "pages", "index",
]);

/** Split a path / identifier / title into lowercase keywords. */
export function keywordsOf(text = "") {
  return [
    ...new Set(
      String(text)
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !STOP_WORDS.has(w)),
    ),
  ];
}

function areaOf(file) {
  if (/tests\/api\//.test(file) || /\.api\.spec\.js$/.test(file)) return "api";
  if (/tests\/visual\//.test(file) || /\.visual\.spec\.js$/.test(file)) return "visual";
  if (/tests\/e2e\//.test(file)) return "e2e";
  if (/\.test\.js$/.test(file)) return "unit";
  return "e2e";
}

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.spec\.js$/.test(entry) || /\.test\.js$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * Scan tests/ for spec files (plus unit tests, so a change to
 * src/generator.js correctly points at tests/generator.test.js).
 * Returns [{ file, type: "spec"|"unit", area, titles, keywords, content }]
 * with paths relative to rootDir.
 */
export function scanInventory(rootDir = ".", testsDir = "tests") {
  return walk(join(rootDir, testsDir))
    .sort()
    .map((full) => {
      const file = relative(rootDir, full).split("\\").join("/");
      const content = readFileSync(full, "utf8");
      const titles = [
        ...content.matchAll(/\btest(?:\.describe)?\(\s*["'`]([^"'`]+)["'`]/g),
      ].map((m) => m[1]);
      return {
        file,
        type: /\.test\.js$/.test(file) ? "unit" : "spec",
        area: areaOf(file),
        titles,
        keywords: keywordsOf(`${file} ${titles.join(" ")}`),
        content,
      };
    });
}

/**
 * Area/keyword impact rules: when a changed path matches, tests in
 * the listed areas (or carrying the listed keywords) are affected.
 */
const IMPACT_RULES = [
  {
    match: /login|auth|session|credential/i,
    areas: ["e2e"],
    keywords: ["login", "auth", "credentials", "password", "locked"],
    reason: "auth/login change",
  },
  {
    match: /contract|schema|validator/i,
    areas: ["api"],
    keywords: ["contract", "schema"],
    reason: "API contract/schema change",
  },
  {
    match: /visual|screenshot|snapshot|\.css$|style/i,
    areas: ["visual"],
    keywords: ["visual", "screenshot", "baseline"],
    reason: "visual/UI change",
  },
  {
    match: /api|endpoint|request|posts/i,
    areas: ["api"],
    keywords: ["api", "posts"],
    reason: "API change",
  },
  {
    match: /basepage|fixtures?|test-data|data-factory|playwright\.config/i,
    areas: ["e2e", "visual"],
    keywords: [],
    reason: "shared page-object/fixture/config change — broad e2e impact",
  },
  {
    match: /self-healing|locator|selector/i,
    areas: ["e2e", "visual"],
    keywords: ["healing", "locator"],
    reason: "locator/self-healing change",
  },
];

/**
 * Rule-based scoring. Returns every inventory item with score +
 * reasons, ranked highest first (score 0 = not affected).
 */
export function scoreTests(changedFiles = [], inventory = []) {
  const changed = changedFiles.map((f) => f.split("\\").join("/"));
  return inventory
    .map((item) => {
      let score = 0;
      const reasons = [];
      for (const file of changed) {
        const stem = basename(file).replace(/\.(spec|test)?\.?js$/, "");
        if (file === item.file) {
          score += 100;
          reasons.push("the changed file itself");
          continue;
        }
        // Real dependency: the test imports the changed module.
        // (Import lines only — a mere string mention in fixture data
        // is not a dependency.)
        const escapedStem = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const importRe = new RegExp(
          `^\\s*(?:import|export)[^\\n]*from\\s*["'][^"']*${escapedStem}(?:\\.js)?["']` +
            `|require\\(\\s*["'][^"']*${escapedStem}(?:\\.js)?["']`,
          "m",
        );
        if (stem && importRe.test(item.content)) {
          score += 50;
          reasons.push(`imports changed module ${basename(file)}`);
        }
        // Unit test named after the changed module.
        if (item.type === "unit" && basename(item.file) === `${stem}.test.js`) {
          score += 50;
          reasons.push(`unit test for ${basename(file)}`);
        }
        for (const rule of IMPACT_RULES) {
          if (!rule.match.test(file)) continue;
          if (rule.areas.includes(item.area)) {
            score += 30;
            reasons.push(`${rule.reason} -> ${item.area} tests`);
          } else if (rule.keywords.some((k) => item.keywords.includes(k))) {
            score += 25;
            reasons.push(`${rule.reason} -> matches "${item.keywords.find((k) => rule.keywords.includes(k))}"`);
          }
        }
        // Keyword overlap between changed path and the test itself.
        const overlap = keywordsOf(file).filter((k) => item.keywords.includes(k));
        if (overlap.length) {
          score += overlap.length * 10;
          reasons.push(`keyword match: ${overlap.join(", ")}`);
        }
      }
      return { ...item, content: undefined, score, reasons: [...new Set(reasons)] };
    })
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
}

/** Suggested command to run the ranked (score > 0) tests, fastest signal first. */
export function suggestedCommand(ranked = []) {
  const affected = ranked.filter((t) => t.score > 0);
  if (!affected.length) return "npx playwright test && npm test";
  const specs = affected.filter((t) => t.type === "spec").map((t) => t.file);
  const units = affected.filter((t) => t.type === "unit").map((t) => t.file);
  const parts = [];
  if (units.length) parts.push(`node --test ${units.join(" ")}`);
  if (specs.length) parts.push(`npx playwright test ${specs.join(" ")}`);
  return parts.join(" && ");
}

/**
 * Optional AI re-ranking of the rule-scored candidates.
 * Returns null when no key / on any failure.
 */
export async function rankWithAI(changedFiles, candidates, options = {}) {
  const env = options.env ?? process.env;
  const entry = Object.entries(PROVIDERS).find(([, p]) => env[p.env]);
  if (!entry || !candidates.length) return null;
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
              `You are a senior QA engineer prioritising regression tests.\n` +
              `Changed files: ${changedFiles.join(", ")}\n` +
              `Candidate tests (rule-scored):\n` +
              candidates
                .map((c) => `- ${c.file} (score ${c.score}): ${c.titles.join("; ")}`)
                .join("\n") +
              `\n\nReturn ONLY a JSON array, most important first: ` +
              `[{"file": "...", "reason": "one short reason"}]. ` +
              `Only use files from the candidate list.`,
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
    if (!Array.isArray(parsed) || !parsed.length) return null;
    return { ranking: parsed, provider: name };
  } catch {
    return null;
  }
}

/**
 * Full pipeline: rule scoring + optional AI re-ranking.
 * Returns { ranked, skipped, command, source } where ranked only
 * contains affected tests (score > 0), most important first.
 */
export async function prioritizeTests(changedFiles = [], inventory = [], options = {}) {
  const scored = scoreTests(changedFiles, inventory);
  let ranked = scored.filter((t) => t.score > 0);
  const skipped = scored.filter((t) => t.score === 0);
  let source = "rules";

  const ai = await rankWithAI(changedFiles, ranked, options);
  if (ai) {
    const byFile = new Map(ranked.map((t) => [t.file, t]));
    const aiOrdered = [];
    for (const entry of ai.ranking) {
      const item = byFile.get(entry.file);
      if (item && !aiOrdered.includes(item)) {
        if (entry.reason) item.reasons = [`AI: ${entry.reason}`, ...item.reasons];
        aiOrdered.push(item);
      }
    }
    // Anything AI did not mention keeps its rule-based place at the end.
    ranked = [...aiOrdered, ...ranked.filter((t) => !aiOrdered.includes(t))];
    source = `ai (${ai.provider}) + rules`;
  }

  return { ranked, skipped, command: suggestedCommand(ranked), source };
}

/** Human-readable ranked list with reasons. */
export function formatPriorities(result, changedFiles = []) {
  const { ranked, skipped, command, source } = result;
  const lines = [
    "=== Test Priorities ===",
    `Changed: ${changedFiles.join(", ") || "(none)"}`,
    `Ranking source: ${source}`,
    "",
  ];
  if (!ranked.length) {
    lines.push(
      "No test looks affected by these changes — run the full suite to be safe:",
      `  ${command}`,
    );
    return lines.join("\n");
  }
  ranked.forEach((t, i) => {
    lines.push(`${i + 1}. [score ${t.score}] ${t.file} (${t.area})`);
    for (const reason of t.reasons) lines.push(`     - ${reason}`);
  });
  if (skipped.length) {
    lines.push("", `Skipped for now (${skipped.length}, no impact detected): ${skipped.map((t) => t.file).join(", ")}`);
  }
  lines.push("", "Run these first:", `  ${command}`);
  return lines.join("\n");
}
