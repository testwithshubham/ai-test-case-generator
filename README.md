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
| 🐞 **AI Bug Report Generator** | Turns a failed test into a ready-to-file Jira-style defect — summary, severity/priority, environment, steps, expected vs actual, suggested assignee. One command converts every failure in a Playwright run into `output/bugs/*.md` |
| 🧱 **Page Object Model** | `BasePage` + page objects, custom fixtures, central test data |
| 🌐 **E2E + API tests** | Real runnable tests against saucedemo.com and JSONPlaceholder |
| 📸 **Visual Testing** | `toHaveScreenshot` baselines for the login page/form/error state + a dependency-free PNG diff helper for CI triage |
| 📜 **API Contract Testing** | Schema validator (required fields, types, nested objects, arrays, enums) reporting *every* violation at once |
| 🎲 **Test Data Factory** | Realistic seeded users/products/orders — same seed, same data, reproducible failures |
| 🖥️ **Cross-Browser + Mobile** | Chromium, Firefox, WebKit and Pixel 5 projects; CI runs Chromium + API for fast feedback |
| 📊 **Report Summary** | Allure-style pass/fail/flaky counts + slowest tests from the Playwright JSON report |
| ⚙️ **CI** | GitHub Actions runs unit + Playwright tests and uploads the HTML report |

Free AI included: works with **Groq** or **Gemini** free API keys
(no credit card), OpenAI, or fully offline in demo/rule-based mode.

## Architecture

```
├── playwright.config.js        # chromium/firefox/webkit/mobile-chrome/api, visual diff config
├── pages/
│   ├── BasePage.js             # common actions via self-healing locators
│   └── LoginPage.js            # Page Object (saucedemo.com)
├── fixtures/
│   └── test-fixtures.js        # injects page objects into tests
├── utils/
│   ├── test-data.js            # users & API payloads
│   └── data-factory.js         # seeded realistic users/products/orders
├── src/
│   ├── generator.js            # AI / rule-based test-case generation
│   ├── playwright-export.js    # cases -> Playwright spec + Markdown table
│   ├── self-healing.js         # locator healing strategies + AI suggestion
│   ├── failure-analyzer.js     # failure classification + AI explanation
│   ├── analyze.js              # CLI for the failure analyzer
│   ├── bug-report.js           # failed test -> Jira-style bug report
│   ├── bug-report-cli.js       # CLI for the bug report generator
│   ├── failed-to-bugs.js       # Playwright JSON results -> output/bugs/*.md
│   ├── visual-diff.js          # PNG dimension/size/diff-% helper (no deps)
│   ├── contract-validator.js   # API response schema validation
│   ├── report-summary.js       # pass/fail/flaky + slowest from JSON report
│   └── index.js                # CLI for the test-case generator
├── tests/
│   ├── e2e/login.spec.js       # positive/negative login tests
│   ├── api/posts.api.spec.js   # REST API tests (Playwright request)
│   ├── api/contract.api.spec.js# API contract tests (nested schemas)
│   ├── visual/homepage.visual.spec.js  # screenshot baselines
│   ├── generator.test.js       # unit tests
│   ├── self-healing.test.js    # unit tests (fake page)
│   ├── failure-analyzer.test.js
│   ├── bug-report.test.js      # severity mapping, markdown, failures->bugs
│   ├── visual-diff.test.js / contract-validator.test.js
│   └── data-factory.test.js / report-summary.test.js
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
npm run test:contract             # API contract tests only
npm run test:visual               # visual regression (first run: --update-snapshots)
npm run test:cross-browser        # chromium + firefox + webkit + mobile-chrome
npm run report                    # open HTML report
npm run summary                   # pass/fail/flaky + slowest tests (after a run)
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

### AI bug report generation

A failed test becomes a Jira-ready defect — severity and owner are
derived from the failure category (a locator break is Minor QA debt,
an HTTP 500 assertion is Critical for the product team):

```bash
# One failure -> output/bug-report.md
npm run bug-report -- --title "valid login redirects to inventory" \
  --error "expect(received).toBe(expected) Expected: 200 Received: 500" \
  --url https://www.saucedemo.com \
  --steps "Open login page; Enter valid credentials; Click Login"

# Every failure in the last Playwright run -> output/bugs/bug-001-*.md
npm run bugs-from-results
```

Each report has summary, severity, priority, environment, steps to
reproduce, expected vs actual, error details, suggested assignee and
labels — paste it into Jira as-is. With an AI key set, the summary is
polished and a likely root cause is added; without one it is fully
rule-based.

## Design decisions

- **Healing is logged, not silent** — every heal is recorded so the
  primary selector gets fixed permanently instead of rotting.
- **Rules before AI** — failure classification is deterministic and
  free; AI only adds explanation when a key is available.
- **Severity follows the category** — bug reports route locator/flaky
  failures to QA as Minor debt and reserve Critical for product
  breakage (HTTP 500, payment, login blocked), so the backlog stays
  signal, not noise.
- **No lock-in** — any OpenAI-compatible provider works; everything
  degrades gracefully with no key at all.
- **Seeded test data** — factory data is deterministic, so a failure
  replays exactly instead of vanishing on re-run.
- **Contracts over status codes** — API tests assert the response shape
  the frontend depends on, and report all violations in one pass.
- **Fast CI, full matrix on demand** — CI runs Chromium + API; the
  cross-browser/mobile matrix runs locally or before release.
- **Visual diffs are reviewed, not auto-accepted** — 1% pixel tolerance
  for rendering noise, animations disabled, baselines updated manually.

## Roadmap

- [ ] Page Object generation from a live page (Playwright codegen + AI cleanup)
- [ ] Jira integration: generate cases directly from a ticket
- [ ] AI summary of visual diffs (what changed, in words)
- [ ] Flakiness dashboard from CI history

## Author

**Shubham Gautam** — QA Automation Engineer | Playwright (JavaScript) | AI-Assisted Testing
[LinkedIn](https://www.linkedin.com/in/shubhamgautam1998/) ·
[Portfolio](https://testwithshubham.github.io/) ·
[GitHub](https://github.com/testwithshubham)
