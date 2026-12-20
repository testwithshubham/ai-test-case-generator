#!/usr/bin/env node
/**
 * CLI for the AI Test Prioritizer.
 *
 * Usage:
 *   npm run prioritize -- --changed "pages/LoginPage.js,src/generator.js"
 *   node src/prioritize-cli.js pages/LoginPage.js src/generator.js
 *   npm run prioritize            # uses `git diff --name-only HEAD` if available
 *
 * Scans tests/ for the test inventory, ranks what to run first for
 * the changed files (rules + optional AI re-ranking when a
 * Groq/Gemini/OpenAI key is set) and prints a ready-to-run command.
 */
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  formatPriorities,
  prioritizeTests,
  scanInventory,
} from "./test-prioritizer.js";

export function parseArgs(argv = []) {
  const changed = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--changed") {
      changed.push(...(argv[++i] || "").split(",").map((s) => s.trim()).filter(Boolean));
    } else {
      changed.push(...argv[i].split(",").map((s) => s.trim()).filter(Boolean));
    }
  }
  return { changed };
}

function changedFromGit() {
  try {
    const out = execSync("git diff --name-only HEAD", { encoding: "utf8" });
    return out.split("\n").map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let { changed } = parseArgs(process.argv.slice(2));
  if (!changed.length) changed = changedFromGit();
  if (!changed.length) {
    console.error("No changed files given and no git diff available.");
    console.error('Usage: npm run prioritize -- --changed "pages/LoginPage.js,src/generator.js"');
    process.exit(1);
  }
  const inventory = scanInventory(".");
  const result = await prioritizeTests(changed, inventory);
  console.log(formatPriorities(result, changed));
}
