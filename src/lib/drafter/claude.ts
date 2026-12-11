import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { PAGE_FIELDS, type Product, type Question } from "../data";
import { composeReply, mismatchNotice } from "./policy";
import type { RuleAnalysis } from "./rules";
import { OPENROUTER_BASE_URL, type AiProvider } from "./provider";
import type { Draft } from "./types";
import { checkAssurances, checkEvidence, checkNumbers } from "./verify";

/** The drafting prompt. PROMPTS.md explains each rule. */
export const SYSTEM_PROMPT = `You draft replies to shopper questions for a small skincare store's Shopify Inbox. A merchant reviews and approves every draft before it is sent.

You will get ONE product page (the page the chat was opened from) and the shopper's message. That page is your only source of facts.

Rules:
1. State only facts that appear on the product page. Do not use general knowledge about ingredients, skincare, shipping, stock, certifications, pregnancy, or store policies. If you know something but the page doesn't say it, it is a gap.
2. Answer every part of the question the page does cover, plainly and directly. If the shopper uses a common name (coconut, vitamin E, shea), you may match it to the INCI name on the page (Cocos Nucifera, Tocopherol, Butyrospermum Parkii) and say so.
3. An ingredient missing from the ingredient list may be stated as "X isn't in the ingredient list". Never turn that into "X-free", "nut-free", "safe", "vegan" or any guarantee. If the shopper has an allergy and the page has no explicit statement about it, add a gap such as "whether it's guaranteed coconut-free".
4. Quote the allergen statement word for word when the question is about allergies or nuts.
5. Do not calculate, estimate or convert anything. Use prices and sizes exactly as written.
6. Put everything the page can't answer in "gaps" as short noun phrases that complete the sentence "Our product page doesn't cover ___", e.g. "shipping to Canada and delivery times", "use during pregnancy", "how long a bottle typically lasts". Do not write the holding line yourself; the app adds it.
7. "answer" is only the answer body: no greeting, no sign-off, no apology for gaps, no promise to follow up. Warm, plain, 1 to 4 short sentences. Refer to the product by its title. Leave "answer" empty if the page answers nothing.
8. For every factual sentence in "answer", add an evidence item: the page field and an exact, word-for-word substring of that field that supports it.
9. If the shopper names a different product from this page (e.g. "the body butter" on a lip balm page), set shopper_named_other_product to true and named_product to their wording (e.g. "the body butter"), and still answer for THIS page's product only.`;

const OutputSchema = z.object({
  answer: z.string(),
  gaps: z.array(z.string()),
  evidence: z.array(z.object({ field: z.enum(PAGE_FIELDS), quote: z.string() })),
  shopper_named_other_product: z.boolean(),
  named_product: z.string(),
});

const JSON_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
    gaps: { type: "array", items: { type: "string" } },
    evidence: {
      type: "array",
      items: {
        type: "object",
        properties: {
          field: { type: "string", enum: [...PAGE_FIELDS] },
          quote: { type: "string" },
        },
        required: ["field", "quote"],
        additionalProperties: false,
      },
    },
    shopper_named_other_product: { type: "boolean" },
    named_product: { type: "string" },
  },
  required: ["answer", "gaps", "evidence", "shopper_named_other_product", "named_product"],
  additionalProperties: false,
} as const;

// Used only if OpenRouter's route to the model doesn't accept a JSON schema:
// the same contract, asked for in words. The zod check below still enforces it.
const JSON_INSTRUCTIONS = `

Reply with ONLY a JSON object, no other text and no code fences, matching this JSON Schema:
${JSON.stringify(JSON_SCHEMA)}`;

const clients = new Map<string, Anthropic>();

/**
 * OpenRouter accepts Anthropic-style requests at https://openrouter.ai/api,
 * so the same SDK talks to either service; only the address and key differ.
 */
function getClient(provider: AiProvider): Anthropic {
  const cacheKey = provider.kind === "openrouter" ? `openrouter:${provider.apiKey}` : "anthropic";
  let client = clients.get(cacheKey);
  if (!client) {
    client =
      provider.kind === "openrouter"
        ? new Anthropic({
            apiKey: null,
            authToken: provider.apiKey,
            baseURL: OPENROUTER_BASE_URL,
            defaultHeaders: { "X-OpenRouter-Title": "Inbox Reply Drafter" },
          })
        : new Anthropic();
    clients.set(cacheKey, client);
  }
  return client;
}

type ModelReply = { stop_reason: string | null; content: Array<{ type: string; text?: string }> };

async function requestDraft(provider: AiProvider, userContent: string): Promise<ModelReply> {
  const client = getClient(provider);
  const system = (text: string) => [{ type: "text" as const, text, cache_control: { type: "ephemeral" as const } }];
  const messages = [{ role: "user" as const, content: userContent }];

  if (provider.kind === "anthropic") {
    return client.beta.messages.create({
      model: provider.model,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: system(SYSTEM_PROMPT),
      output_config: { effort: "medium", format: { type: "json_schema", schema: JSON_SCHEMA } },
      messages,
    });
  }

  // OpenRouter: ask for schema-constrained JSON first. If the route rejects
  // that option (400), ask again with the schema written into the prompt.
  try {
    return await client.messages.create({
      model: provider.model,
      max_tokens: 4000,
      system: system(SYSTEM_PROMPT),
      output_config: { format: { type: "json_schema", schema: JSON_SCHEMA } },
      messages,
    });
  } catch (err) {
    if (!(err instanceof Anthropic.BadRequestError)) throw err;
    return client.messages.create({
      model: provider.model,
      max_tokens: 4000,
      system: system(SYSTEM_PROMPT + JSON_INSTRUCTIONS),
      messages,
    });
  }
}

/** Pulls the JSON object out of a reply, tolerating code fences or stray text. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("no JSON object found");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

export class ClaudeDraftRejected extends Error {}

/**
 * Asks Claude for a grounded answer, then verifies it. Throws
 * ClaudeDraftRejected when a guardrail fails, so the caller can fall back to
 * the rule-based draft.
 */
export async function draftWithClaude(q: Question, p: Product, rules: RuleAnalysis, provider: AiProvider): Promise<Draft> {
  const page = Object.fromEntries(PAGE_FIELDS.map((f) => [f, p[f]]));
  const userContent = [
    `PRODUCT PAGE (the only allowed source):\n${JSON.stringify(page, null, 2)}`,
    `SHOPPER MESSAGE (from ${q.shopper_first_name || "a shopper"}):\n${q.question_text}`,
  ].join("\n\n");

  const response = await requestDraft(provider, userContent);

  if (response.stop_reason === "refusal") throw new ClaudeDraftRejected("model declined the request");
  if (response.stop_reason === "max_tokens") throw new ClaudeDraftRejected("response was cut off");
  const text = response.content.flatMap((blk) => (blk.type === "text" && blk.text ? [blk.text] : [])).join("");
  let parsed: z.infer<typeof OutputSchema>;
  try {
    parsed = OutputSchema.parse(extractJson(text));
  } catch {
    throw new ClaudeDraftRejected("response was not valid JSON for the schema");
  }

  const answer = parsed.answer.trim();
  const problem =
    checkEvidence(parsed.evidence, p) ??
    (answer ? checkNumbers(answer, p) : null) ??
    (answer ? checkAssurances(answer, p) : null) ??
    (answer && parsed.evidence.length === 0 ? "answer has no supporting quotes" : null) ??
    (rules.hardGaps.length && parsed.gaps.length === 0
      ? `answered something no product page covers (${rules.hardGaps.join(", ")})`
      : null);
  if (problem) throw new ClaudeDraftRejected(problem);

  const flags = new Set(rules.draft.flags);
  const mentioned = rules.draft.mentionedProduct ?? (parsed.shopper_named_other_product ? parsed.named_product || "a different product" : undefined);
  if (mentioned) flags.add("product_mismatch");
  const gaps = [...new Set(parsed.gaps.map((g) => g.trim().replace(/\.$/, "")).filter(Boolean))];

  return {
    questionId: q.question_id,
    productId: p.product_id,
    reply: composeReply({
      firstName: q.shopper_first_name,
      opener: rules.draft.flags.includes("order_issue") && /damaged/.test(rules.draft.reply) ? "I'm so sorry your order arrived damaged." : undefined,
      mismatch: mentioned ? mismatchNotice(mentioned, p.title) : undefined,
      body: answer ? [answer] : [],
      gaps,
    }),
    coverage: !answer ? "none" : gaps.length ? "partial" : "full",
    gaps,
    flags: [...flags],
    mentionedProduct: mentioned,
    evidence: parsed.evidence,
    engine: "claude",
  };
}
