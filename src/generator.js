// Core logic: turns a user story into structured test cases.
// Works in two modes:
//  1. AI mode  - if OPENAI_API_KEY is set, asks an LLM to generate cases.
//  2. Demo mode - rule-based generation, no API key needed (great for trying it out).

const CATEGORIES = ["positive", "negative", "edge", "ui", "api"];
// OpenAI-compatible providers. Groq and Gemini have free tiers (no card).
const PROVIDERS = {
  groq: { url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b" },
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash" },
  openai: { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" },
};


export function buildPrompt(story, count) {
  const howMany = count
    ? `Generate exactly ${count} test cases.`
    : "Generate as many test cases as needed for full coverage of this story (typically 12-25). Do not stop at a fixed number; cover every acceptance criterion, validation, boundary and error path you can identify.";
  return `You are a senior QA engineer with 3+ years of experience. Given the user story below, generate thorough test cases.

User story: "${story}"

${howMany}

Return ONLY a JSON array. Each item must have:
- "id": "TC-001" style, sequential
- "title": clear, specific test title
- "category": one of ${CATEGORIES.join(", ")}
- "priority": "high" | "medium" | "low"
- "preconditions": what must be true before the test starts
- "steps": array of detailed step strings, each step one action with the exact data to enter where relevant
- "testData": the data used in this test (or "N/A")
- "expected": exact expected result, including messages/status codes where relevant

Cover: happy path, every validation rule, negative cases, boundary values, edge cases, UI/responsive, API status codes and error responses, security basics (unauthorized access, injection in inputs), and accessibility basics where relevant. Make steps executable by a tester who has never seen the feature.`;
}

export async function generateWithAI(story, apiKey, provider = "openai", count) {
  const p = PROVIDERS[provider] || PROVIDERS.openai;
  const res = await fetch(p.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL || p.model,
      messages: [{ role: "user", content: buildPrompt(story, count) }],
      temperature: 0.4,
    }),
  });
  if (!res.ok) throw new Error(`AI API error: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const text = data.choices[0].message.content.replace(/```json|```/g, "").trim();
  return JSON.parse(text);
}

// Rule-based fallback so the tool works without an API key.
export function generateDemo(story) {
  const feature = story.replace(/^as a[n]? .+? I want (to )?/i, "").replace(/ so that .+$/i, "").trim();
  const base = feature.charAt(0).toUpperCase() + feature.slice(1);
  const templates = [
    ["positive", "high", `${base} works with valid input`, ["Open the feature page", "Enter valid data", "Submit"], "Action succeeds and success message is shown"],
    ["negative", "high", `${base} fails with empty input`, ["Open the feature page", "Leave required fields empty", "Submit"], "Validation error is shown, no submission happens"],
    ["negative", "medium", `${base} fails with invalid data format`, ["Open the feature page", "Enter invalid format data", "Submit"], "Clear error message explains the correct format"],
    ["edge", "medium", `${base} handles maximum length input`, ["Open the feature page", "Enter maximum allowed characters", "Submit"], "Input is accepted or gracefully truncated with a message"],
    ["edge", "low", `${base} handles special characters`, ["Open the feature page", "Enter special characters and emojis", "Submit"], "No crash; data is stored/displayed safely"],
    ["ui", "medium", `${base} page is responsive on mobile`, ["Open the page on a mobile viewport (375px)", "Check layout and buttons"], "All elements are visible, tappable and not overlapping"],
    ["api", "high", `API returns success for valid ${feature} request`, ["Send POST request with valid payload", "Check response"], "Status 200/201 with expected JSON body"],
    ["api", "medium", `API rejects unauthorized ${feature} request`, ["Send request without auth token", "Check response"], "Status 401 Unauthorized"],
  ];
  return templates.map(([category, priority, title, steps, expected], i) => ({
    id: `TC-${String(i + 1).padStart(3, "0")}`,
    title, category, priority, steps, expected,
  }));
}

export async function generateTestCases(story, count) {
  if (process.env.GROQ_API_KEY)
    return { source: "ai (Groq, free)", cases: await generateWithAI(story, process.env.GROQ_API_KEY, "groq", count) };
  if (process.env.GEMINI_API_KEY)
    return { source: "ai (Gemini, free)", cases: await generateWithAI(story, process.env.GEMINI_API_KEY, "gemini", count) };
  if (process.env.OPENAI_API_KEY)
    return { source: "ai (OpenAI)", cases: await generateWithAI(story, process.env.OPENAI_API_KEY, "openai", count) };
  return { source: "demo (rule-based, set GROQ_API_KEY or GEMINI_API_KEY for free AI mode)", cases: generateDemo(story) };
}
