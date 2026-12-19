#!/usr/bin/env node
/**
 * CLI: node src/analyze.js "error text" ["test title"]
 * Example:
 *   node src/analyze.js "Timeout 5000ms exceeded waiting for locator('#login')" "login test"
 */
import { analyzeFailure } from "./failure-analyzer.js";

const errorText =
  process.argv[2] ||
  "Timeout 5000ms exceeded.\nwaiting for locator('[data-test=\"login-button\"]')";
const testTitle = process.argv[3] || "demo: login test";

const result = await analyzeFailure(errorText, testTitle);

console.log(`\nTest:            ${result.testTitle}`);
console.log(`Category:        ${result.category}`);
console.log(`Confidence:      ${result.confidence}`);
console.log(`Suggested action: ${result.suggestedAction}`);
if (result.aiExplanation) {
  console.log(`\nAI explanation:\n${result.aiExplanation}`);
} else {
  console.log(
    "\n(No AI key found — set GROQ_API_KEY or GEMINI_API_KEY for a free AI explanation.)"
  );
}
