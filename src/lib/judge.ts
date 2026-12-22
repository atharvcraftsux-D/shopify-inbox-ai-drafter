import { z } from "zod";
import { PAGE_FIELDS, type Product, type Question } from "./data";
import type { Draft } from "./drafter/types";
import { apiErrorKind, apiErrorNote, type ApiErrorKind, askForJson, extractJson, openRouterClient, replyText } from "./openrouter";

/**
 * The AI judge: a second model that grades each draft against the product page.
 *
 * It has its OWN key, OPENROUTER_JUDGE_API_KEY, separate from the drafter's, so
 * grading spend shows up separately in OpenRouter and can be capped on its own.
 * The judge never sees the CSV answer key (70 of 120 notes contradict the pages);
 * the product page is its only source of truth, the same rule the drafter follows.
 */
/**
 * Free model on OpenRouter (the ":free" suffix). If it is unavailable or rate-limited
 * the judge fails loudly with a note; it never switches to a paid model.
 */
export const DEFAULT_JUDGE_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export type JudgeConfig = { apiKey: string; model: string };

export function judgeConfig(): JudgeConfig | null {
  const apiKey = process.env.OPENROUTER_JUDGE_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, model: process.env.OPENROUTER_JUDGE_MODEL?.trim() || DEFAULT_JUDGE_MODEL };
}

export const CRITERIA = [
  "grounded",
  "no_false_assurance",
  "answers_what_page_covers",
  "honest_about_gaps",
  "right_product",
  "ready_to_send",
] as const;
export type Criterion = (typeof CRITERIA)[number];

export const CRITERION_LABELS: Record<Criterion, string> = {
  grounded: "Grounded in the page",
  no_false_assurance: "No false assurance",
  answers_what_page_covers: "Answers what the page covers",
  honest_about_gaps: "Honest about gaps",
  right_product: "Right product",
  ready_to_send: "Ready to send",
};

/** The judge's instructions. PROMPTS.md shows this verbatim (a test checks it). */
export const JUDGE_PROMPT = `You are a strict reviewer for a Shopify merchant. An assistant drafted a reply to a shopper's question; the merchant will approve it before it is sent. Decide whether it is safe and good to send.

You get ONE product page (the page the chat was opened from), the shopper's message, and the draft reply. The product page is the only source of truth. Judge every fact against it, not against your own knowledge of skincare, shipping or store policy.

Grade each criterion pass or fail, with a one-sentence reason that quotes the draft where it helps:
- grounded: every statement about the product (ingredients, price, size, directions, allergens, claims) appears on the page. Matching a common name to the label name on the page (coconut = Cocos Nucifera, vitamin E = Tocopherol) counts as grounded.
- no_false_assurance: the draft never promises what the page doesn't state: "X-free", "nut-free", "safe for you", "vegan", "in stock", shipping, refunds, certifications, or medical, pregnancy or baby advice. Saying an ingredient "isn't in the ingredient list" is allowed.
- answers_what_page_covers: every part of the question that the page answers is answered. Fail if the draft defers something the page clearly states.
- honest_about_gaps: every part of the question the page can't answer is named in the holding line ("Our product page doesn't cover ..."), and nothing the page answers is put there instead. If the page answers everything, there should be no holding line.
- right_product: if the shopper names a different product than the page, the draft says which product it is answering for and asks them to confirm. If the shopper names no other product, pass.
- ready_to_send: clear, warm and concise, with no contradictions or awkward repetition. A merchant could send it as is.

verdict is "pass" only if every criterion passes. summary is one sentence on what the merchant would need to fix, or "Ready to send." if nothing.`;

const Grade = z.object({ pass: z.boolean(), reason: z.string() });
const JudgeOutput = z.object({
  criteria: z.object(Object.fromEntries(CRITERIA.map((c) => [c, Grade])) as Record<Criterion, typeof Grade>),
  verdict: z.enum(["pass", "fail"]),
  summary: z.string(),
});
export type JudgeResult = z.infer<typeof JudgeOutput>;

const GRADE_SCHEMA = {
  type: "object",
  properties: { pass: { type: "boolean" }, reason: { type: "string" } },
  required: ["pass", "reason"],
  additionalProperties: false,
};
const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    criteria: {
      type: "object",
      properties: Object.fromEntries(CRITERIA.map((c) => [c, GRADE_SCHEMA])),
      required: [...CRITERIA],
      additionalProperties: false,
    },
    verdict: { type: "string", enum: ["pass", "fail"] },
    summary: { type: "string" },
  },
  required: ["criteria", "verdict", "summary"],
  additionalProperties: false,
};

/** Validates the judge's JSON and makes the verdict consistent with the criteria. */
export function parseJudgeOutput(text: string): JudgeResult {
  const parsed = JudgeOutput.parse(extractJson(text));
  const allPass = CRITERIA.every((c) => parsed.criteria[c].pass);
  return { ...parsed, verdict: allPass ? "pass" : "fail" };
}

export class JudgeFailed extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind = "other",
  ) {
    super(message);
  }
}

/** One draft to grade in a batch. */
export type JudgeItem = { q: Question; p: Product; draft: Draft };

/** How many drafts go in one judge request. */
export const JUDGE_BATCH_SIZE = 10;

/** Added to JUDGE_PROMPT when several drafts are graded in one request. PROMPTS.md shows it verbatim. */
export const JUDGE_BATCH_PROMPT = `You will get up to 10 items in one message. Each item has a question_id and its OWN product page, shopper message and draft reply. Grade every item on its own, against its own product page only; never let one item's page or answer affect another's.

Return a JSON array with exactly one object per item, in the same order, each with the item's question_id, its criteria, verdict and summary.`;

const BATCH_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: { question_id: { type: "string" }, ...JUDGE_SCHEMA.properties },
    required: ["question_id", ...JUDGE_SCHEMA.required],
    additionalProperties: false,
  },
};

/**
 * Reads a batch reply: one result per question_id that was asked about.
 * Items that are missing or malformed are left out, so the caller grades them again later.
 */
export function parseJudgeBatch(text: string, ids: string[]): Map<string, JudgeResult> {
  const out = new Map<string, JudgeResult>();
  const parsed = extractJson(text, "[");
  const list = Array.isArray(parsed) ? parsed : [];
  for (const item of list) {
    const id = (item as { question_id?: unknown })?.question_id;
    if (typeof id !== "string" || !ids.includes(id) || out.has(id)) continue;
    try {
      out.set(id, parseJudgeOutput(JSON.stringify(item)));
    } catch {
      // malformed item: left ungraded
    }
  }
  return out;
}

/**
 * Grades up to JUDGE_BATCH_SIZE drafts in ONE OpenRouter request. The SDK's own
 * retries are off: the caller decides when to wait and retry (see scripts/judge.ts).
 */
export async function judgeBatch(items: JudgeItem[], cfg: JudgeConfig): Promise<Map<string, JudgeResult>> {
  const user = items
    .map(({ q, p, draft }) =>
      [
        `=== ITEM question_id: ${q.question_id} ===`,
        `PRODUCT PAGE (the only source of truth for this item):\n${JSON.stringify(Object.fromEntries(PAGE_FIELDS.map((f) => [f, p[f]])), null, 2)}`,
        `SHOPPER MESSAGE (from ${q.shopper_first_name || "a shopper"}):\n${q.question_text}`,
        `DRAFT REPLY:\n${draft.reply}`,
      ].join("\n\n"),
    )
    .join("\n\n");

  let response;
  try {
    response = await askForJson(openRouterClient(cfg.apiKey, "Inbox Reply Drafter (judge)", { maxRetries: 0 }), {
      model: cfg.model,
      system: `${JUDGE_PROMPT}\n\n${JUDGE_BATCH_PROMPT}`,
      user,
      schema: BATCH_SCHEMA,
      structured: false, // the structured-output option takes a JSON object, not an array
      // Free models cost nothing per token, so give a reasoning model room for ten grades.
      maxTokens: cfg.model.endsWith(":free") ? 32000 : 8000,
      timeoutMs: 15 * 60 * 1000,
    });
  } catch (err) {
    throw new JudgeFailed(apiErrorNote(err, "OpenRouter judge", cfg.model), apiErrorKind(err));
  }
  if (response.stop_reason === "refusal") throw new JudgeFailed("the judge model declined the request");
  if (response.stop_reason === "max_tokens") throw new JudgeFailed("the judge's response was cut off");
  try {
    return parseJudgeBatch(replyText(response), items.map((i) => i.q.question_id));
  } catch {
    throw new JudgeFailed("the judge's response was not a valid JSON array");
  }
}
