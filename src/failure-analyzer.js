/**
 * AI failure analyzer.
 *
 * Classifies a Playwright failure as one of:
 *   bug | flaky | environment | locator
 * using fast rules first, then (if an AI key is present)
 * an LLM explanation with a suggested next action.
 *
 * Why: triage is where QA time goes. A locator break, a
 * flaky timing issue and a real product bug need completely
 * different owners — this tells you which one you have.
 */

const RULES = [
  {
    category: "locator",
    patterns: [
      /strict mode violation/i,
      /waiting for (locator|selector)/i,
      /element.*not found/i,
      /no element matches/i,
      /self-healing failed/i,
    ],
    action: "Update the page-object selector; check the self-healing log for the healed locator.",
  },
  {
    category: "environment",
    patterns: [
      /net::ERR_/i,
      /ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i,
      /navigation timeout/i,
      /502|503|504|bad gateway|service unavailable/i,
      /browser has been closed/i,
    ],
    action: "Check the test environment / network / deployment health, then re-run.",
  },
  {
    category: "flaky",
    patterns: [
      /timeout.*exceeded/i,
      /element is not (stable|visible|enabled)/i,
      /intercept(s|ed) pointer events/i,
      /test timeout/i,
      /race|timing/i,
    ],
    action: "Likely timing: replace fixed waits with auto-waiting assertions, check animations/network idle.",
  },
  {
    category: "bug",
    patterns: [
      /expect\(.*\)\.(toBe|toEqual|toContain|toHave)/i,
      /expected .* received/i,
      /assertion/i,
      /status code|expected 20\d/i,
    ],
    action: "Assertion mismatch with a stable page — treat as a product bug until proven otherwise; file a defect with the trace.",
  },
];

export function classifyFailure(errorText = "", testTitle = "") {
  const text = `${testTitle}\n${errorText}`;
  for (const rule of RULES) {
    const hit = rule.patterns.find((p) => p.test(text));
    if (hit) {
      return {
        category: rule.category,
        confidence: "high (rule match)",
        matchedPattern: String(hit),
        suggestedAction: rule.action,
      };
    }
  }
  return {
    category: "bug",
    confidence: "low (no rule matched, defaulting to bug)",
    matchedPattern: null,
    suggestedAction: "Inspect the trace/screenshot; add a rule to the analyzer once the cause is known.",
  };
}

const PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", env: "GROQ_API_KEY" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", env: "GEMINI_API_KEY" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_KEY" },
};

export async function explainWithAI(errorText, testTitle, classification, options = {}) {
  const env = options.env ?? process.env;
  const provider = Object.values(PROVIDERS).find((p) => env[p.env]);
  if (!provider) return null;
  const fetchFn = options.fetchFn ?? fetch;
  try {
    const res = await fetchFn(provider.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env[provider.env]}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          {
            role: "user",
            content:
              `You are a senior QA engineer triaging a Playwright failure.\n` +
              `Test: ${testTitle || "(unknown)"}\n` +
              `Rule-based classification: ${classification.category}\n` +
              `Error:\n${errorText.slice(0, 4000)}\n\n` +
              `In 3 short lines: likely root cause, who should fix it, and the first debugging step.`,
          },
        ],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

export async function analyzeFailure(errorText, testTitle = "", options = {}) {
  const classification = classifyFailure(errorText, testTitle);
  const aiExplanation = await explainWithAI(errorText, testTitle, classification, options);
  return { testTitle, ...classification, aiExplanation };
}
