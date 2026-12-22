/**
 * Grades drafts with the AI judge (OPENROUTER_JUDGE_API_KEY in .env.local) and
 * writes JUDGE.md. Each question costs one judge request, plus one drafting
 * request if the drafter's own AI key is set.
 *
 *   npm run judge                  # 8 representative questions
 *   npm run judge -- Q-024 Q-118   # specific questions
 *   npm run judge -- --all         # all 120 questions
 *   npm run judge -- --all --fresh # grade everything again, ignoring saved grades
 *
 * Grades are saved to JUDGE.json as they come in. A run that hits the free
 * model's rate limit waits once and tries again; if the limit is still there it
 * stops, and the next run of the same command carries on from that question.
 * A saved grade is reused only while the draft text and judge model are unchanged.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getProduct, getQuestion, getQuestions } from "../src/lib/data";
import { draftReply, engineLabel } from "../src/lib/drafter";
import { CRITERIA, CRITERION_LABELS, judgeConfig, judgeDraft, JudgeFailed, type JudgeConfig, type JudgeResult } from "../src/lib/judge";
import { draftHash, loadStore, reusableGrade, saveStore } from "../src/lib/judge-store";
import type { Product, Question } from "../src/lib/data";
import type { Draft } from "../src/lib/drafter/types";

const SAMPLE = ["Q-001", "Q-013", "Q-024", "Q-025", "Q-035", "Q-118", "Q-119", "Q-120"];

/** Hand-written notes below this line in JUDGE.md are kept when the report is rewritten. */
const NOTES_MARKER = "<!-- Notes below this line are written by hand and kept between runs. -->";

/** How long to wait before the one retry after a rate limit. Free models allow a set number of requests per minute. */
const RETRY_WAIT_SECONDS = Number(process.env.JUDGE_RETRY_WAIT_SECONDS ?? 65);

type Row = { id: string; product: string; engine: string; result?: JudgeResult; error?: string; reused?: boolean };

const sleep = (s: number) => new Promise((resolve) => setTimeout(resolve, s * 1000));

async function grade(q: Question, p: Product, draft: Draft, cfg: JudgeConfig): Promise<JudgeResult> {
  try {
    return await judgeDraft(q, p, draft, cfg);
  } catch (err) {
    if (!(err instanceof JudgeFailed && err.kind === "rate_limit")) throw err;
    console.log(`${q.question_id}  rate-limited; waiting ${RETRY_WAIT_SECONDS}s and trying once more...`);
    await sleep(RETRY_WAIT_SECONDS);
    return judgeDraft(q, p, draft, cfg);
  }
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const cfg = judgeConfig();
  if (!cfg) {
    console.log("No judge key found. Paste your key after OPENROUTER_JUDGE_API_KEY= in .env.local, then run this again.");
    process.exitCode = 1;
    return;
  }

  const args = process.argv.slice(2);
  const fresh = args.includes("--fresh");
  const named = args.filter((a) => !a.startsWith("--"));
  const ids = args.includes("--all") ? getQuestions().map((q) => q.question_id) : named.length ? named : SAMPLE;
  const command = `npm run judge -- ${args.join(" ")}`.trim().replace(/ --$/, "");
  console.log(`Judge: ${cfg.model} via OpenRouter\nDrafter: ${engineLabel()}\nGrading ${ids.length} drafts${fresh ? " (ignoring saved grades)" : ""}...\n`);

  const store = loadStore();
  const rows: Row[] = [];
  let stopped: string | undefined;
  let newlyGraded = 0;

  for (const id of ids) {
    const q = getQuestion(id);
    const p = q && getProduct(q.product_id);
    const draft = q && (await draftReply(id));
    if (!q || !p || !draft) {
      console.log(`${id}: unknown question`);
      continue;
    }
    const row: Row = { id, product: p.title, engine: draft.engine === "claude" ? "AI" : "rules" };
    rows.push(row);

    const saved = fresh ? undefined : reusableGrade(store, id, draft.reply, cfg.model);
    if (saved) {
      row.result = saved.result;
      row.reused = true;
      continue;
    }
    if (stopped) continue; // left for the next run

    try {
      row.result = await grade(q, p, draft, cfg);
      newlyGraded++;
      store[id] = {
        product: row.product,
        engine: row.engine,
        model: cfg.model,
        draftHash: draftHash(draft.reply),
        gradedAt: new Date().toISOString(),
        result: row.result,
      };
      saveStore(store);
      const failed = CRITERIA.filter((c) => !row.result!.criteria[c].pass);
      console.log(`${id}  ${row.result.verdict.toUpperCase()}${failed.length ? `  (failed: ${failed.join(", ")})` : ""}`);
    } catch (err) {
      if (err instanceof JudgeFailed && err.kind !== "other") {
        // Rate limit, bad key or no credit: every later request would fail the same way.
        stopped = `${id}: ${err.message.replace(/\.$/, "")}`;
        console.log(`${id}  STOPPED: ${err.message}`);
      } else {
        row.error = err instanceof JudgeFailed ? err.message : String(err);
        console.log(`${id}  NOT GRADED: ${row.error}`);
      }
    }
  }

  const graded = rows.filter((r) => r.result);
  const passed = graded.filter((r) => r.result!.verdict === "pass").length;
  const waiting = rows.filter((r) => !r.result && !r.error).length;
  const errored = rows.filter((r) => r.error).length;
  const reused = graded.filter((r) => r.reused).length;
  const pct = (n: number) => (graded.length ? `${Math.round((100 * n) / graded.length)}%` : "-");

  const previous = existsSync("JUDGE.md") ? readFileSync("JUDGE.md", "utf8") : "";
  const notes = previous.includes(NOTES_MARKER) ? previous.slice(previous.indexOf(NOTES_MARKER)) : NOTES_MARKER + "\n";
  const status =
    waiting > 0
      ? ` **${waiting} not graded yet**: the run stopped at ${stopped}. Run \`${command}\` again later to continue from there.`
      : "";
  const lines = [
    "# AI judge report",
    "",
    `Judge model: \`${cfg.model}\` via OpenRouter (key: \`OPENROUTER_JUDGE_API_KEY\`). Drafter: ${engineLabel()}.`,
    "",
    "The judge grades each draft against the product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md). Grades are saved in JUDGE.json; a grade is reused only while the draft and judge model are unchanged.",
    "",
    `**${passed} of ${graded.length} graded drafts pass every criterion (${pct(passed)}).** ${graded.length} of ${rows.length} drafts graded.${status}${errored ? ` ${errored} could not be graded (see the table).` : ""}`,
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
        : `| ${r.id} | ${r.product} | ${r.engine} | ${r.error ? "not graded" : "not graded yet"} | ${r.error ?? "Waiting for the next run."} |`,
    ),
    "",
    "## Failed criteria",
    "",
    ...(graded.some((r) => r.result!.verdict === "fail")
      ? graded.flatMap((r) =>
          CRITERIA.filter((c) => !r.result!.criteria[c].pass).map((c) => `- **${r.id}**, ${CRITERION_LABELS[c]}: ${r.result!.criteria[c].reason}`),
        )
      : ["None."]),
    "",
    notes.trimEnd(),
    "",
  ];
  writeFileSync("JUDGE.md", lines.join("\n"));

  console.log(`\nGraded ${newlyGraded} now, reused ${reused} saved grades.`);
  if (stopped) console.log(`Stopped at ${stopped}. Run \`${command}\` again later to continue.`);
  console.log(`${passed} of ${graded.length} graded drafts passed; ${waiting} still to grade. Report written to JUDGE.md.`);
}

void main();
