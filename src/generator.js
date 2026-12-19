// Core logic: turns a user story into structured test cases.
// Works in two modes:
//  1. AI mode  - if OPENAI_API_KEY is set, asks an LLM to generate cases.
//  2. Demo mode - rule-based generation, no API key needed (great for trying it out).

const CATEGORIES = ["positive", "negative", "edge", "ui", "api"];

export function buildPrompt(story) {
  return `You are a senior QA engineer. Given the user story below, generate test cases.

User story: "${story}"

Return ONLY a JSON array. Each item must have:
- "id": "TC-001" style
- "title": short test title
- "category": one of ${CATEGORIES.join(", ")}
- "priority": "high" | "medium" | "low"
- "steps": array of step strings
- "expected": expected result string

Cover positive, negative, edge, UI and API scenarios. Generate 8-12 cases.`;
}

export async function generateWithAI(story, apiKey) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [{ role: "user", content: buildPrompt(story) }],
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

export async function generateTestCases(story) {
  const key = process.env.OPENAI_API_KEY;
  if (key) return { source: "ai", cases: await generateWithAI(story, key) };
  return { source: "demo (rule-based, set OPENAI_API_KEY for AI mode)", cases: generateDemo(story) };
}
