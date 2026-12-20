#!/usr/bin/env node
import { writeFileSync, mkdirSync } from "node:fs";
import { generateTestCases } from "./generator.js";
import { toPlaywrightSpec, toMarkdownTable } from "./playwright-export.js";

const args = process.argv.slice(2);
const demoStory =
  "As a user, I want to login with email and password so that I can access my dashboard";
const countIdx = args.indexOf("--count");
const count = countIdx >= 0 ? parseInt(args[countIdx + 1], 10) : undefined;
const storyArgs = countIdx >= 0 ? args.filter((_, j) => j !== countIdx && j !== countIdx + 1) : args;
const story = storyArgs.includes("--demo") || storyArgs.length === 0 ? demoStory : storyArgs.join(" ");

const { source, cases } = await generateTestCases(story, count);

console.log(`\nUser story: ${story}`);
console.log(`Generated ${cases.length} test cases (source: ${source})\n`);
for (const tc of cases) {
  console.log(`${tc.id} [${tc.category}/${tc.priority}] ${tc.title}`);
}

mkdirSync("output", { recursive: true });
writeFileSync("output/test-cases.md", toMarkdownTable(cases, story));
writeFileSync("output/generated.spec.js", toPlaywrightSpec(cases, story));
writeFileSync("output/test-cases.json", JSON.stringify(cases, null, 2));
console.log("\nSaved: output/test-cases.md, output/generated.spec.js, output/test-cases.json");
