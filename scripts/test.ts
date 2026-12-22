// Guardrail and policy tests. Usage: npm test
import assert from "node:assert/strict";
import { getProduct, getQuestions } from "../src/lib/data";
import { readFileSync } from "node:fs";
import { SYSTEM_PROMPT, extractJson } from "../src/lib/drafter/claude";
import { aiProvider } from "../src/lib/drafter/provider";
import { draftWithRules } from "../src/lib/drafter/rules";
import { checkAssurances, checkEvidence, checkNumbers } from "../src/lib/drafter/verify";
import {
  CRITERIA,
  JUDGE_BATCH_PROMPT,
  JUDGE_BATCH_SIZE,
  JUDGE_PROMPT,
  judgeConfig,
  parseJudgeBatch,
  parseJudgeOutput,
  type JudgeResult,
} from "../src/lib/judge";
import { draftHash, reusableGrade, type JudgeStore } from "../src/lib/judge-store";
import { apiErrorKind } from "../src/lib/openrouter";
import Anthropic from "@anthropic-ai/sdk";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`  FAIL ${name}\n       ${(e as Error).message}`);
    process.exitCode = 1;
  }
}

const balm = getProduct("DSP-003")!; // Baby Bottom Balm: no almond, no nut statement
const butter = getProduct("DSP-022")!; // Whipped Shea Body Butter: coconut + shea

console.log("Guardrails on AI drafts");
test("rejects a quote that isn't on the page", () => {
  assert.ok(checkEvidence([{ field: "ingredient_list", quote: "Prunus Amygdalus Dulcis Oil" }], balm));
});
test("accepts a real quote (case and spacing ignored)", () => {
  assert.equal(checkEvidence([{ field: "ingredient_list", quote: "zinc  oxide" }], balm), null);
});
test("rejects a quote attributed to the wrong field", () => {
  assert.ok(checkEvidence([{ field: "allergen_statement", quote: "Zinc Oxide" }], balm));
});
test("rejects a price that isn't on the page", () => {
  assert.ok(checkNumbers("It's $12.50 for 75 g.", balm));
});
test("accepts the page's own price and size", () => {
  assert.equal(checkNumbers("It's $14.00 for 75 g.", balm), null);
});
test('rejects "it\'s nut-free" when the page never says so', () => {
  assert.ok(checkAssurances("Good news, it's nut-free!", balm));
});
test('allows "we can\'t call it nut-free"', () => {
  assert.equal(checkAssurances("So we can't call it nut-free.", balm), null);
});
test('rejects "safe for your baby"', () => {
  assert.ok(checkAssurances("It's safe for your baby.", butter));
});

console.log("No-answer rule on every question");
for (const q of getQuestions()) {
  const p = getProduct(q.product_id)!;
  const { draft } = draftWithRules(q, p);
  test(`${q.question_id}: every quote is on the page, no unbacked assurance`, () => {
    assert.equal(checkEvidence(draft.evidence, p), null);
    // The answer paragraphs only: the fixed holding line names topics ("refund") without claiming anything.
    const body = draft.reply
      .split("\n\n")
      .slice(1, -1)
      .filter((para) => !para.includes("I'd rather check than guess"))
      .join(" ");
    assert.equal(checkAssurances(body, p), null);
  });
  test(`${q.question_id}: a gap always produces the holding line, and only then`, () => {
    const hasHolding = draft.reply.includes("I'd rather check than guess");
    assert.equal(hasHolding, draft.gaps.length > 0);
  });
}

console.log("Specific policy cases");
const byId = (id: string) => {
  const q = getQuestions().find((x) => x.question_id === id)!;
  return draftWithRules(q, getProduct(q.product_id)!).draft;
};
test("Q-001 almond on Baby Bottom Balm: says not listed, never 'nut-free', merchant confirms facility", () => {
  const d = byId("Q-001");
  assert.match(d.reply, /Almond isn't in the Baby Bottom Balm's ingredient list/);
  assert.doesNotMatch(d.reply, /\bis nut-free|it's nut-free/);
  assert.ok(d.gaps.some((g) => /facility/.test(g)));
});
test("Q-002 'body butter' asked from Rose Lip Balm page is flagged as a product mismatch", () => {
  assert.ok(byId("Q-002").flags.includes("product_mismatch"));
});
test("Q-006 'Contains coconut oil' is not treated as a nut warning", () => {
  assert.doesNotMatch(byId("Q-006").reply, /can't describe it as nut-free/);
});
test("Q-013 shipping to Canada: holding line only", () => {
  const d = byId("Q-013");
  assert.equal(d.coverage, "none");
  assert.ok(d.gaps[0].includes("Canada"));
});
test("Q-078 'cracked heels' is not a damaged order", () => {
  assert.ok(!byId("Q-078").flags.includes("order_issue"));
});
test("never says 'no nut oils' when coconut, shea, argan or apricot is listed (AI judge, Q-024)", () => {
  for (const q of getQuestions()) {
    const d = draftWithRules(q, getProduct(q.product_id)!).draft;
    const list = getProduct(q.product_id)!.ingredient_list;
    if (/Cocos Nucifera|Butyrospermum|Argania|Prunus Armeniaca/i.test(list)) {
      assert.doesNotMatch(d.reply, /neither are any other nut oils|doesn't include any nut oils/, q.question_id);
    }
  }
  const d = byId("Q-024");
  assert.match(d.reply, /contains coconut/);
  assert.ok(d.gaps.some((g) => g.includes("coconut") && g.includes("nut allergy")));
});
test("preservatives not named on the page become a gap (AI judge, Q-119)", () => {
  assert.ok(byId("Q-119").gaps.some((g) => g.includes("preservatives")));
});
test("a different product: the notice says this page doesn't cover it (AI judge, Q-022)", () => {
  assert.match(byId("Q-022").reply, /page, which doesn't cover the calming gel\./);
  for (const q of getQuestions()) {
    const d = byId(q.question_id);
    if (d.mentionedProduct) assert.match(d.reply, new RegExp(`which doesn't cover ${d.mentionedProduct}\\.`), q.question_id);
  }
});
test("a shopper who reacts gets the page's allergen note quoted (AI judge, Q-029)", () => {
  assert.match(byId("Q-029").reply, /allergen note says: "Contains lanolin \(from sheep's wool\)\."/);
});
test("never says an ingredient 'can be made from' something the page doesn't state (AI judge, Q-051)", () => {
  for (const q of getQuestions()) assert.doesNotMatch(byId(q.question_id).reply, /can be made from|is made from|derived from/i, q.question_id);
  const d = byId("Q-051");
  assert.match(d.reply, /Coconut isn't named in/);
  assert.ok(d.gaps.some((g) => g.includes("Caprylic/Capric Triglyceride") && g.includes("coconut")));
});
test("AI check rejects 'can be made from coconut' when the page doesn't say it (Q-051)", () => {
  const balm = getProduct(getQuestions().find((q) => q.question_id === "Q-051")!.product_id)!;
  assert.ok(checkAssurances("Caprylic/Capric Triglyceride can be made from coconut.", balm));
  assert.equal(checkAssurances("Coconut isn't named in the ingredient list.", balm), null);
});
test("AI check rejects 'no nut oils' when the list has coconut", () => {
  const coconut = getProduct(getQuestions().find((q) => q.question_id === "Q-024")!.product_id)!;
  assert.ok(checkAssurances("The balm doesn't include any nut oils or nut extracts.", coconut));
  assert.equal(checkAssurances("Almond isn't in the ingredient list.", coconut), null);
});

// --- Which AI service is used, from the env file ---
function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const keys = ["OPENROUTER_API_KEY", "OPENROUTER_MODEL", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "DRAFTER_ENGINE", "OPENROUTER_JUDGE_API_KEY", "OPENROUTER_JUDGE_MODEL"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)));
  try {
    fn();
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}
test("no key: offline rules", () => withEnv({}, () => assert.equal(aiProvider(), null)));
test("empty OpenRouter key line: offline rules", () => withEnv({ OPENROUTER_API_KEY: "  " }, () => assert.equal(aiProvider(), null)));
test("OpenRouter key: Claude Opus 5.5 via OpenRouter", () =>
  withEnv({ OPENROUTER_API_KEY: "sk-or-v1-test" }, () => {
    const p = aiProvider();
    assert.equal(p?.kind, "openrouter");
    assert.equal(p?.model, "anthropic/claude-opus-5.5");
  }));
test("OpenRouter wins over an Anthropic key; model can be overridden", () =>
  withEnv({ OPENROUTER_API_KEY: "sk-or-v1-test", ANTHROPIC_API_KEY: "x", OPENROUTER_MODEL: "anthropic/claude-sonnet-5.5" }, () => {
    const p = aiProvider();
    assert.equal(p?.kind, "openrouter");
    assert.equal(p?.model, "anthropic/claude-sonnet-5.5");
  }));
test("DRAFTER_ENGINE=rules turns the AI off", () =>
  withEnv({ OPENROUTER_API_KEY: "sk-or-v1-test", DRAFTER_ENGINE: "rules" }, () => assert.equal(aiProvider(), null)));
test("PROMPTS.md shows the drafting prompt exactly as the code sends it", () => {
  const doc = readFileSync("PROMPTS.md", "utf8").replace(/\r\n/g, "\n");
  assert.ok(doc.includes(SYSTEM_PROMPT));
});
test("JSON is read even inside code fences", () => {
  assert.deepEqual(extractJson('```json\n{"answer":"hi"}\n```'), { answer: "hi" });
  assert.throws(() => extractJson("no json here"));
});


// --- The AI judge and its own key ---
test("no judge key: the judge is off", () => withEnv({}, () => assert.equal(judgeConfig(), null)));
test("the drafter's key alone does not turn on the judge", () =>
  withEnv({ OPENROUTER_API_KEY: "sk-or-v1-drafter" }, () => assert.equal(judgeConfig(), null)));
test("judge key: separate key, free Nemotron by default", () =>
  withEnv({ OPENROUTER_API_KEY: "sk-or-v1-drafter", OPENROUTER_JUDGE_API_KEY: "sk-or-v1-judge" }, () => {
    const cfg = judgeConfig();
    assert.equal(cfg?.apiKey, "sk-or-v1-judge");
    assert.equal(cfg?.model, "nvidia/nemotron-3.5-super-vl:free");
  }));
test("judge model can be overridden", () =>
  withEnv({ OPENROUTER_JUDGE_API_KEY: "sk-or-v1-judge", OPENROUTER_JUDGE_MODEL: "anthropic/claude-sonnet-5.5" }, () =>
    assert.equal(judgeConfig()?.model, "anthropic/claude-sonnet-5.5")));
const grades = (failing: string[] = []) =>
  Object.fromEntries(CRITERIA.map((c) => [c, { pass: !failing.includes(c), reason: "r" }]));
test("judge verdict is forced to fail when any criterion fails", () => {
  const out = parseJudgeOutput(JSON.stringify({ criteria: grades(["grounded"]), verdict: "pass", summary: "s" }));
  assert.equal(out.verdict, "fail");
});
test("judge verdict passes when every criterion passes", () => {
  const out = parseJudgeOutput("```json\n" + JSON.stringify({ criteria: grades(), verdict: "pass", summary: "Ready to send." }) + "\n```");
  assert.equal(out.verdict, "pass");
});
test("judge output missing a criterion is rejected", () => {
  const partial = grades();
  delete partial.grounded;
  assert.throws(() => parseJudgeOutput(JSON.stringify({ criteria: partial, verdict: "pass", summary: "s" })));
});
test("PROMPTS.md shows the judge prompt exactly as the code sends it", () => {
  const doc = readFileSync("PROMPTS.md", "utf8").replace(/\r\n/g, "\n");
  assert.ok(doc.includes(JUDGE_PROMPT));
});

// --- Batch grading: one JSON array, one verdict per question_id ---
const item = (id: string, failing: string[] = []) => ({ question_id: id, criteria: grades(failing), verdict: "pass", summary: "s" });
test("a batch reply is read per question_id, verdicts forced to match the criteria", () => {
  const out = parseJudgeBatch(JSON.stringify([item("Q-001"), item("Q-002", ["grounded"])]), ["Q-001", "Q-002"]);
  assert.equal(out.get("Q-001")?.verdict, "pass");
  assert.equal(out.get("Q-002")?.verdict, "fail");
});
test("a batch reply in a code fence still parses", () => {
  assert.equal(parseJudgeBatch("```json\n" + JSON.stringify([item("Q-003")]) + "\n```", ["Q-003"]).size, 1);
});
test("batch items not asked about, repeated or malformed are left out", () => {
  const bad = { question_id: "Q-002", verdict: "pass" };
  const out = parseJudgeBatch(JSON.stringify([item("Q-001"), item("Q-001", ["grounded"]), item("Q-999"), bad]), ["Q-001", "Q-002"]);
  assert.deepEqual([...out.keys()], ["Q-001"]);
  assert.equal(out.get("Q-001")?.verdict, "pass"); // first answer for an ID wins
});
test("a batch reply that isn't an array grades nothing", () => {
  assert.equal(parseJudgeBatch(JSON.stringify(item("Q-001")), ["Q-001"]).size, 0);
});
test("batches hold 10 drafts", () => assert.equal(JUDGE_BATCH_SIZE, 10));
test("PROMPTS.md shows the batch prompt exactly as the code sends it", () => {
  assert.ok(readFileSync("PROMPTS.md", "utf8").replace(/\r\n/g, "\n").includes(JUDGE_BATCH_PROMPT));
});

// --- Judge resume: saved grades and stopping on limits ---
const savedGrade = (reply: string, model: string): JudgeStore => ({
  "Q-001": {
    product: "p",
    engine: "rules",
    model,
    draftHash: draftHash(reply),
    gradedAt: "2026-12-22T00:00:00Z",
    result: { criteria: grades() as JudgeResult["criteria"], verdict: "pass", summary: "Ready to send." },
  },
});
test("a saved grade is reused for the same draft and judge model", () =>
  assert.ok(reusableGrade(savedGrade("Hi there", "m"), "Q-001", "Hi there", "m")));
test("a changed draft is graded again", () =>
  assert.equal(reusableGrade(savedGrade("Hi there", "m"), "Q-001", "Hi there!", "m"), undefined));
test("a different judge model grades again", () =>
  assert.equal(reusableGrade(savedGrade("Hi there", "m"), "Q-001", "Hi there", "other"), undefined));
test("a question with no saved grade is graded", () =>
  assert.equal(reusableGrade(savedGrade("Hi there", "m"), "Q-002", "Hi there", "m"), undefined));
test("API errors are sorted into stop-the-run kinds", () => {
  const err = (status: number) => Anthropic.APIError.generate(status, undefined, "x", new Headers());
  assert.equal(apiErrorKind(err(429)), "rate_limit");
  assert.equal(apiErrorKind(err(401)), "key");
  assert.equal(apiErrorKind(err(402)), "credits");
  assert.equal(apiErrorKind(err(500)), "other");
  assert.equal(apiErrorKind(new Error("boom")), "other");
});
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
