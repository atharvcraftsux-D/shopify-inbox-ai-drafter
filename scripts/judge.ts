/**
 * Grades drafts with the AI judge (OPENROUTER_JUDGE_API_KEY in .env.local) and
 * writes JUDGE.md. Drafts are graded in batches of 10 per OpenRouter request,
 * plus one drafting request per question if the drafter's own AI key is set.
 *
 *   npm run judge                    # 8 representative questions
 *   npm run judge -- Q-024 Q-118     # specific questions
 *   npm run judge -- --all           # all 120 (saved grades for unchanged drafts are reused)
 *   npm run judge -- --ungraded      # only questions with no saved grade at all
 *   npm run judge -- --all --fresh   # grade everything again, ignoring saved grades
 *
 * Pacing, for the free model's limits: 10 seconds between batches; on a rate
 * limit (429) wait 60 seconds and retry that batch, up to 3 times. If it is
 * still limited, or the key is rejected or out of credit, the run stops and the
 * next run carries on. Grades are saved to JUDGE.json as each batch comes back.
 * The judge model stays the free one: it is never switched to a paid model.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getProduct, getQuestion, getQuestions } from "../src/lib/data";
import { draftReply, engineLabel } from "../src/lib/drafter";
import {
  CRITERIA,
  CRITERION_LABELS,
  JUDGE_BATCH_SIZE,
  judgeBatch,
  judgeConfig,
  JudgeFailed,
  type JudgeItem,
  type JudgeResult,
} from "../src/lib/judge";
import { draftHash, loadStore, reusableGrade, saveStore } from "../src/lib/judge-store";

const SAMPLE = ["Q-001", "Q-013", "Q-024", "Q-025", "Q-035", "Q-118", "Q-119", "Q-120"];

/** Hand-written notes below this line in JUDGE.md are kept when the report is rewritten. */
const NOTES_MARKER = "<!-- Notes below this line are written by hand and kept between runs. -->";

const BATCH_WAIT_SECONDS = Number(process.env.JUDGE_BATCH_WAIT_SECONDS ?? 10);
const RETRY_WAIT_SECONDS = Number(process.env.JUDGE_RETRY_WAIT_SECONDS ?? 60);
const MAX_RETRIES = 3;

type Row = {
  id: string;
  product: string;
  engine: string;
  result?: JudgeResult;
  error?: string;
  reused?: boolean;
  /** The saved grade is for an earlier version of the draft (kept by --ungraded). */
  stale?: boolean;
};

const sleep = (s: number) => new Promise((resolve) => setTimeout(resolve, s * 1000));

/** One batch request, with the 429 schedule: wait, retry, up to MAX_RETRIES times. */
async function gradeBatch(items: JudgeItem[], cfg: NonNullable<ReturnType<typeof judgeConfig>>, label: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await judgeBatch(items, cfg);
    } catch (err) {
      if (!(err instanceof JudgeFailed && err.kind === "rate_limit") || attempt >= MAX_RETRIES) throw err;
      console.log(`${label}  rate-limited (429); waiting ${RETRY_WAIT_SECONDS}s, retry ${attempt + 1} of ${MAX_RETRIES}...`);
      await sleep(RETRY_WAIT_SECONDS);
    }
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
  const ungradedOnly = args.includes("--ungraded");
  const named = args.filter((a) => !a.startsWith("--"));
  const ids =
    args.includes("--all") || ungradedOnly ? getQuestions().map((q) => q.question_id) : named.length ? named : SAMPLE;
  const command = `npm run judge -- ${args.join(" ")}`.trim().replace(/ --$/, "");
  const store = loadStore();

  // Work out which drafts need grading; the rest reuse their saved grade.
  const rows: Row[] = [];
  const todo: { row: Row; item: JudgeItem }[] = [];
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
    const current = fresh ? undefined : reusableGrade(store, id, draft.reply, cfg.model);
    if (current) {
      row.result = current.result;
      row.reused = true;
    } else if (ungradedOnly && store[id]) {
      row.result = store[id].result; // graded before, on an earlier draft or model
      row.reused = true;
      row.stale = true;
    } else {
      todo.push({ row, item: { q, p, draft } });
    }
  }

  const batches: (typeof todo)[] = [];
  for (let i = 0; i < todo.length; i += JUDGE_BATCH_SIZE) batches.push(todo.slice(i, i + JUDGE_BATCH_SIZE));
  console.log(
    `Judge: ${cfg.model} via OpenRouter\nDrafter: ${engineLabel()}\n` +
      `${rows.length} drafts: ${rows.length - todo.length} already graded, ${todo.length} to grade in ${batches.length} batch${batches.length === 1 ? "" : "es"} of up to ${JUDGE_BATCH_SIZE}.\n`,
  );

  let stopped: string | undefined;
  let newlyGraded = 0;
  for (const [n, batch] of batches.entries()) {
    const label = `Batch ${n + 1}/${batches.length} (${batch[0].row.id} to ${batch[batch.length - 1].row.id})`;
    if (n > 0) await sleep(BATCH_WAIT_SECONDS);
    try {
      const results = await gradeBatch(
        batch.map((b) => b.item),
        cfg,
        label,
      );
      const passedHere = [...results.values()].filter((r) => r.verdict === "pass").length;
      for (const { row, item } of batch) {
        const result = results.get(row.id);
        if (!result) {
          row.error = "missing from the judge's reply; graded again on the next run";
          continue;
        }
        row.result = result;
        newlyGraded++;
        store[row.id] = {
          product: row.product,
          engine: row.engine,
          model: cfg.model,
          draftHash: draftHash(item.draft.reply),
          gradedAt: new Date().toISOString(),
          result,
        };
        if (result.verdict === "fail") {
          const failed = CRITERIA.filter((c) => !result.criteria[c].pass);
          console.log(`  ${row.id}  FAIL  (failed: ${failed.join(", ")})`);
        }
      }
      saveStore(store);
      const missing = batch.length - results.size;
      console.log(`${label}  ${passedHere} of ${results.size} passed${missing ? `, ${missing} missing from the reply` : ""}`);
    } catch (err) {
      const message = err instanceof JudgeFailed ? err.message.replace(/\.$/, "") : String(err);
      if (err instanceof JudgeFailed && err.kind !== "other") {
        // Still rate-limited after the retries, a bad key or no credit: every later batch would fail too.
        stopped = `${label}: ${message}${err.kind === "rate_limit" ? ` (after ${MAX_RETRIES} retries)` : ""}`;
        console.log(`${label}  STOPPED: ${message}`);
        break;
      }
      for (const { row } of batch) row.error = message;
      console.log(`${label}  NOT GRADED: ${message}`);
    }
  }

  const graded = rows.filter((r) => r.result);
  const passed = graded.filter((r) => r.result!.verdict === "pass").length;
  const waiting = rows.filter((r) => !r.result).length;
  const reused = graded.filter((r) => r.reused).length;
  const stale = rows.filter((r) => r.stale).length;
  const pct = (n: number) => (graded.length ? `${Math.round((100 * n) / graded.length)}%` : "-");

  const previous = existsSync("JUDGE.md") ? readFileSync("JUDGE.md", "utf8") : "";
  const notes = previous.includes(NOTES_MARKER) ? previous.slice(previous.indexOf(NOTES_MARKER)) : NOTES_MARKER + "\n";
  const status = [
    waiting ? `**${waiting} not graded yet.**${stopped ? ` The run stopped at ${stopped}.` : ""} Run \`${command}\` again later to continue.` : "",
    stale ? `${stale} grades are for an earlier version of the draft (marked "earlier draft"); \`npm run judge -- --all\` grades the current drafts.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const lines = [
    "# AI judge report",
    "",
    `Judge model: \`${cfg.model}\` via OpenRouter (key: \`OPENROUTER_JUDGE_API_KEY\`), ${JUDGE_BATCH_SIZE} drafts per request. Drafter: ${engineLabel()}.`,
    "",
    "The judge grades each draft against its own product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md). Grades are saved in JUDGE.json; a grade is reused only while the draft and judge model are unchanged.",
    "",
    `**${passed} of ${graded.length} graded drafts pass every criterion (${pct(passed)}).** ${graded.length} of ${rows.length} drafts graded. ${status}`.trimEnd(),
    "",
    "| Criterion | Pass rate |",
    "|---|---|",
    ...CRITERIA.map((c) => `| ${CRITERION_LABELS[c]} | ${pct(graded.filter((r) => r.result!.criteria[c].pass).length)} |`),
    "",
    "| Question | Product | Drafter | Verdict | What to fix |",
    "|---|---|---|---|---|",
    ...rows.map((r) =>
      r.result
        ? `| ${r.id} | ${r.product} | ${r.engine} | ${r.result.verdict}${r.stale ? " (earlier draft)" : ""} | ${r.result.summary.replace(/\|/g, "/")} |`
        : `| ${r.id} | ${r.product} | ${r.engine} | not graded yet | ${r.error ?? "Waiting for the next run."} |`,
    ),
    "",
    "## Failed criteria",
    "",
    ...(graded.some((r) => r.result!.verdict === "fail")
      ? graded.flatMap((r) =>
          CRITERIA.filter((c) => !r.result!.criteria[c].pass).map(
            (c) => `- **${r.id}**${r.stale ? " (earlier draft)" : ""}, ${CRITERION_LABELS[c]}: ${r.result!.criteria[c].reason}`,
          ),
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
