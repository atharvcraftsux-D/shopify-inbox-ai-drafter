/**
 * Drafts a few sample questions with the configured AI service, to check the
 * key works. Each draft is one paid request on your OpenRouter/Anthropic account.
 *
 *   npm run try-ai                 # 4 representative questions
 *   npm run try-ai -- Q-024 Q-118  # specific questions
 */
import { existsSync } from "node:fs";

import { draftReply, engineLabel } from "../src/lib/drafter";
import { aiProvider } from "../src/lib/drafter/provider";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!aiProvider()) {
    console.log("No AI key found. Paste your key after OPENROUTER_API_KEY= in .env.local, then run this again.");
    process.exitCode = 1;
    return;
  }

  const ids = process.argv.slice(2).length ? process.argv.slice(2) : ["Q-024", "Q-118", "Q-119", "Q-120"];
  console.log(`Engine: ${engineLabel()}\n`);

  let aiCount = 0;
  for (const id of ids) {
    const d = await draftReply(id, { fresh: true });
    if (!d) {
      console.log(`${id}: unknown question\n`);
      continue;
    }
    if (d.engine === "claude") aiCount++;
    console.log(`=== ${id} · ${d.engine === "claude" ? "AI draft" : "rule-based fallback"} · coverage ${d.coverage}`);
    if (d.engineNote) console.log(`NOTE: ${d.engineNote}`);
    console.log(d.reply);
    console.log(`Evidence: ${d.evidence.map((e) => `${e.field}: "${e.quote}"`).join(" | ") || "none"}\n`);
  }
  console.log(`${aiCount} of ${ids.length} drafts were written by the AI and passed the page checks.`);
}

void main();
