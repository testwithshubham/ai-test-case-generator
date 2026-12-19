# AI-Powered Test Automation Framework

A Playwright (JavaScript) test automation framework enhanced with AI:
**AI test-case generation**, **self-healing locators**, and an
**AI failure analyzer** — built by **Shubham Gautam**, QA Automation
Engineer with 3+ years of experience (2+ years Playwright automation,
1 year AI-assisted testing, where AI-assisted test design cut
test-case design time by 40% and regression effort by 35%).

## Features

| Feature | What it does |
|---|---|
| 🤖 **AI Test Case Generator** | Turns a user story into structured test cases (positive / negative / edge / UI / API) + a ready Playwright spec |
| 🩹 **Self-Healing Locators** | When a selector breaks, falls back through test-id → role → placeholder → text → AI-suggested selector, and logs every heal |
| 🔍 **AI Failure Analyzer** | Classifies failures as **bug / flaky / environment / locator** with a suggested action and optional AI root-cause explanation |
| 🧱 **Page Object Model** | `BasePage` + page objects, custom fixtures, central test data |
| 🌐 **E2E + API tests** | Real runnable tests against saucedemo.com and JSONPlaceholder |
| ⚙️ **CI** | GitHub Actions runs unit + Playwright tests and uploads the HTML report |

Free AI included: works with **Groq** or **Gemini** free API keys
(no credit card), OpenAI, or fully offline in demo/rule-based mode.

## Architecture

```
├── playwright.config.js        # projects: chromium (E2E) + api, HTML/JSON reporters
├── pages/
│   ├── BasePage.js             # common actions via self-healing locators
│   └── LoginPage.js            # Page Object (saucedemo.com)
├── fixtures/
│   └── test-fixtures.js        # injects page objects into tests
├── utils/
│   └── test-data.js            # users & API payloads
├── src/
│   ├── generator.js            # AI / rule-based test-case generation
│   ├── playwright-export.js    # cases -> Playwright spec + Markdown table
│   ├── self-healing.js         # locator healing strategies + AI suggestion
│   ├── failure-analyzer.js     # failure classification + AI explanation
│   ├── analyze.js              # CLI for the failure analyzer
│   └── index.js                # CLI for the test-case generator
├── tests/
│   ├── e2e/login.spec.js       # positive/negative login tests
│   ├── api/posts.api.spec.js   # REST API tests (Playwright request)
│   ├── generator.test.js       # unit tests
│   ├── self-healing.test.js    # unit tests (fake page)
│   └── failure-analyzer.test.js
└── .github/workflows/playwright.yml
```

## How to run

Requires Node.js 18+.

```bash
npm install
npx playwright install chromium   # first time only

# Unit tests (no browser needed)
npm test

# E2E + API tests
npm run test:e2e
npm run test:api
npm run report                    # open HTML report
```

### AI test-case generation

```bash
# Demo mode — no key needed
npm run demo

# Your own story
node src/index.js "As a user, I want to search products by name"

# Free AI mode (Groq: console.groq.com · Gemini: aistudio.google.com)
GROQ_API_KEY=gsk_... node src/index.js "As a user, I want to reset my password"
GEMINI_API_KEY=...   node src/index.js "As a user, I want to reset my password"
```

Output lands in `output/`: `test-cases.md`, `generated.spec.js`, `test-cases.json`.

### Failure analysis

```bash
npm run analyze -- "Timeout waiting for locator('#login')" "login test"
# Category: locator
# Suggested action: Update the page-object selector; check the self-healing log...
```

With a Groq/Gemini/OpenAI key set, you also get an AI root-cause explanation.

## Design decisions

- **Healing is logged, not silent** — every heal is recorded so the
  primary selector gets fixed permanently instead of rotting.
- **Rules before AI** — failure classification is deterministic and
  free; AI only adds explanation when a key is available.
- **No lock-in** — any OpenAI-compatible provider works; everything
  degrades gracefully with no key at all.

## Roadmap

- [ ] Page Object generation from a live page (Playwright codegen + AI cleanup)
- [ ] Jira integration: generate cases directly from a ticket
- [ ] Visual regression with AI diff summary
- [ ] Flakiness dashboard from CI history

## Author

**Shubham Gautam** — QA Automation Engineer | Playwright (JavaScript) | AI-Assisted Testing
[LinkedIn](https://www.linkedin.com/in/shubhamgautam1998/) ·
[Portfolio](https://testwithshubham.github.io/) ·
[GitHub](https://github.com/testwithshubham)
