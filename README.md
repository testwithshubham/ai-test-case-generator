# AI Test Case Generator

Generate structured test cases **and** Playwright test scripts from a plain-English user story.

Built by **Shubham Gautam**, QA Automation Engineer — based on 3+ years of QA experience
(2+ years Playwright/JavaScript automation, 1 year AI-assisted testing), where AI-assisted
test design cut test-case design time by 40%.

## What it does

Give it a user story:

```
"As a user, I want to login with email and password so that I can access my dashboard"
```

It generates 8–12 test cases across **positive, negative, edge, UI and API** categories,
each with ID, priority, steps and expected result — and exports them as:

- `output/test-cases.md` — readable Markdown table (for Jira/TestRail import or review)
- `output/generated.spec.js` — ready-to-run Playwright spec skeleton
- `output/test-cases.json` — structured data for tooling

## Run it

No dependencies. Requires Node.js 18+.

```bash
# Demo mode (rule-based, no API key needed)
npm run demo

# Your own story
node src/index.js "As a user, I want to search products by name"

# AI mode with a FREE model (no credit card):
#   Groq   -> free key from console.groq.com (1,000 requests/day)
GROQ_API_KEY=gsk_... node src/index.js "As a user, I want to reset my password"
#   Gemini -> free key from aistudio.google.com
GEMINI_API_KEY=... node src/index.js "As a user, I want to reset my password"
#   OpenAI (paid)
OPENAI_API_KEY=sk-... node src/index.js "As a user, I want to reset my password"
```

## Test

```bash
npm test
```

## How it works

1. `src/generator.js` — builds a QA-focused prompt and calls an LLM (AI mode),
   or falls back to rule-based templates (demo mode) so it works anywhere.
2. `src/playwright-export.js` — converts cases into a Playwright spec and a Markdown table.
3. `src/index.js` — CLI entry point.

## Roadmap

- [ ] Page Object Model generation from a live page (Playwright codegen + AI cleanup)
- [ ] Self-healing locators: AI suggests a new locator when a test fails
- [ ] Jira integration: create test cases directly from a ticket
- [ ] Failure analyzer: AI explains why a test failed (bug vs flaky vs environment)

## Author

Shubham Gautam — QA Automation Engineer | Playwright (JavaScript) | AI-Assisted Testing
[LinkedIn](https://www.linkedin.com/in/shubhamgautam1998/) ·
[Portfolio](https://testwithshubham.github.io/)
