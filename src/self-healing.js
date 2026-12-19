/**
 * Self-healing locators.
 *
 * When the primary selector no longer matches (UI changed),
 * try fallback strategies in order of stability:
 *   test-id -> role+name -> placeholder -> text -> css variations
 * If all fail and an AI key is present (Groq/Gemini/OpenAI),
 * ask the model to suggest a new selector from the page HTML.
 *
 * Every heal is logged so the team can fix the primary
 * selector permanently instead of relying on healing forever.
 */

export const healingLog = [];

function logHeal(event) {
  healingLog.push({ at: new Date().toISOString(), ...event });
  console.warn(
    `[self-healing] "${event.primary}" failed, healed via ${event.strategy}: ${event.healedWith}`
  );
}

/** Build ordered fallback locator factories from hints. */
export function fallbackStrategies(page, hints = {}) {
  const strategies = [];
  if (hints.testId)
    strategies.push(["test-id", () => page.getByTestId(hints.testId)]);
  if (hints.role)
    strategies.push([
      "role",
      () => page.getByRole(hints.role, hints.name ? { name: hints.name } : undefined),
    ]);
  if (hints.placeholder)
    strategies.push(["placeholder", () => page.getByPlaceholder(hints.placeholder)]);
  if (hints.text)
    strategies.push(["text", () => page.getByText(hints.text, { exact: false })]);
  if (hints.css)
    for (const css of [].concat(hints.css))
      strategies.push(["css", () => page.locator(css)]);
  return strategies;
}

async function exists(locator) {
  try {
    return (await locator.count()) > 0;
  } catch {
    return false;
  }
}

/**
 * Resolve a locator, healing if needed.
 * @returns the first locator that matches an element.
 * @throws if nothing matches and AI cannot suggest a working selector.
 */
export async function healLocator(page, primary, hints = {}, options = {}) {
  const primaryLocator = page.locator(primary);
  if (await exists(primaryLocator)) return primaryLocator;

  for (const [strategy, make] of fallbackStrategies(page, hints)) {
    const candidate = make();
    if (await exists(candidate)) {
      logHeal({ primary, strategy, healedWith: describeHint(strategy, hints) });
      return candidate;
    }
  }

  // Last resort: ask AI to suggest a selector from the page HTML.
  const aiSelector = await suggestSelectorWithAI(page, primary, hints, options);
  if (aiSelector) {
    const candidate = page.locator(aiSelector);
    if (await exists(candidate)) {
      logHeal({ primary, strategy: "ai", healedWith: aiSelector });
      return candidate;
    }
  }

  throw new Error(
    `Self-healing failed: no locator matched for "${primary}" ` +
      `(hints: ${JSON.stringify(hints)})`
  );
}

function describeHint(strategy, hints) {
  if (strategy === "test-id") return `[data-testid="${hints.testId}"]`;
  if (strategy === "role") return `role=${hints.role} name="${hints.name ?? ""}"`;
  if (strategy === "placeholder") return `placeholder="${hints.placeholder}"`;
  if (strategy === "text") return `text="${hints.text}"`;
  return strategy;
}

const PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", env: "GROQ_API_KEY" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", env: "GEMINI_API_KEY" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_KEY" },
};

export function pickProvider(env = process.env) {
  for (const [name, p] of Object.entries(PROVIDERS))
    if (env[p.env]) return { name, ...p, key: env[p.env] };
  return null;
}

export async function suggestSelectorWithAI(page, primary, hints, options = {}) {
  const provider = options.provider ?? pickProvider(options.env);
  if (!provider) return null;
  let html = "";
  try {
    html = (await page.content()).slice(0, 8000);
  } catch {
    return null;
  }
  const fetchFn = options.fetchFn ?? fetch;
  try {
    const res = await fetchFn(provider.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          {
            role: "user",
            content:
              `A Playwright selector "${primary}" no longer matches. ` +
              `Hints: ${JSON.stringify(hints)}. ` +
              `From this HTML, reply with ONLY one CSS selector that targets the same element:\n${html}`,
          },
        ],
        temperature: 0,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim();
    return text ? text.replace(/```/g, "").trim() : null;
  } catch {
    return null;
  }
}
