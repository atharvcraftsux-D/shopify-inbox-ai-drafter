/**
 * Grades drafts with the AI judge (OPENROUTER_JUDGE_API_KEY in .env.local) and
 * writes JUDGE.md. Each question costs one judge request, plus one drafting
 * request if the drafter's own AI key is set.
 *
 *   npm run judge                  # 8 representative questions
 *   npm run judge -- Q-024 Q-118   # specific questions
 *   npm run judge -- --all         # all 120 questions
 */
import { existsSync, writeFileSync } from "node:fs";
import { getProduct, getQuestion, getQuestions } from "../src/lib/data";
import { draftReply, engineLabel } from "../src/lib/drafter";
import { CRITERIA, CRITERION_LABELS, judgeConfig, judgeDraft, JudgeFailed, type JudgeResult } from "../src/lib/judge";

const SAMPLE = ["Q-001", "Q-013", "Q-024", "Q-025", "Q-035", "Q-118", "Q-119", "Q-120"];

type Row = { id: string; product: string; engine: string; result?: JudgeResult; error?: string };

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const cfg = judgeConfig();
  if (!cfg) {
    console.log("No judge key found. Paste your key after OPENROUTER_JUDGE_API_KEY= in .env.local, then run this again.");
    process.exitCode = 1;
    return;
  }

  const args = process.argv.slice(2);
  const ids = args.includes("--all") ? getQuestions().map((q) => q.question_id) : args.length ? args : SAMPLE;
  console.log(`Judge: ${cfg.model} via OpenRouter\nDrafter: ${engineLabel()}\nGrading ${ids.length} drafts...\n`);

  const rows: Row[] = [];
  for (const id of ids) {
    const q = getQuestion(id);
    const p = q && getProduct(q.product_id);
    const draft = q && (await draftReply(id));
    if (!q || !p || !draft) {
      console.log(`${id}: unknown question`);
      continue;
    }
    const row: Row = { id, product: p.title, engine: draft.engine === "claude" ? "AI" : "rules" };
    try {
      row.result = await judgeDraft(q, p, draft, cfg);
      const failed = CRITERIA.filter((c) => !row.result!.criteria[c].pass);
      console.log(`${id}  ${row.result.verdict.toUpperCase()}${failed.length ? `  (failed: ${failed.join(", ")})` : ""}`);
    } catch (err) {
      row.error = err instanceof JudgeFailed ? err.message : String(err);
      console.log(`${id}  NOT GRADED: ${row.error}`);
      if (/key was rejected|out of credits/.test(row.error)) {
        rows.push(row);
        break;
      }
    }
    rows.push(row);
  }

  const graded = rows.filter((r) => r.result);
  const passed = graded.filter((r) => r.result!.verdict === "pass").length;
  const pct = (n: number) => (graded.length ? `${Math.round((100 * n) / graded.length)}%` : "-");
  const lines = [
    "# AI judge report",
    "",
    `Judge model: \`${cfg.model}\` via OpenRouter (key: \`OPENROUTER_JUDGE_API_KEY\`). Drafter: ${engineLabel()}.`,
    "",
    "The judge grades each draft against the product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md).",
    "",
    `**${passed} of ${graded.length} drafts pass every criterion (${pct(passed)}).**${rows.length > graded.length ? ` ${rows.length - graded.length} could not be graded.` : ""}`,
    "",
    "| Criterion | Pass rate |",
    "|---|---|",
    ...CRITERIA.map((c) => `| ${CRITERION_LABELS[c]} | ${pct(graded.filter((r) => r.result!.criteria[c].pass).length)} |`),
    "",
    "| Question | Product | Drafter | Verdict | What to fix |",
    "|---|---|---|---|---|",
    ...rows.map((r) =>
      r.result
        ? `| ${r.id} | ${r.product} | ${r.engine} | ${r.result.verdict} | ${r.result.summary.replace(/\|/g, "/")} |`
        : `| ${r.id} | ${r.product} | ${r.engine} | not graded | ${r.error} |`,
    ),
    "",
    "## Failed criteria",
    "",
    ...graded.flatMap((r) =>
      CRITERIA.filter((c) => !r.result!.criteria[c].pass).map((c) => `- **${r.id}**, ${CRITERION_LABELS[c]}: ${r.result!.criteria[c].reason}`),
    ),
    "",
  ];
  writeFileSync("JUDGE.md", lines.join("\n"));
  console.log(`\n${passed} of ${graded.length} passed. Report written to JUDGE.md.`);
}

void main();
