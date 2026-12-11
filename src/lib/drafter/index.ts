import Anthropic from "@anthropic-ai/sdk";
import { getProduct, getQuestion } from "../data";
import { CLAUDE_MODEL, ClaudeDraftRejected, draftWithClaude } from "./claude";
import { draftWithRules } from "./rules";
import type { Draft } from "./types";

export type EngineMode = "claude" | "rules";

/**
 * Claude is used when an API key is configured (or DRAFTER_ENGINE=claude,
 * e.g. after `ant auth login`). Otherwise the offline rule-based drafter runs,
 * so the app works for anyone who clones it.
 */
export function engineMode(): EngineMode {
  const forced = process.env.DRAFTER_ENGINE;
  if (forced === "claude" || forced === "rules") return forced;
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? "claude" : "rules";
}

export function engineLabel(): string {
  return engineMode() === "claude" ? `Claude (${CLAUDE_MODEL}) + page-quote checks` : "Offline rules (no API key set)";
}

const claudeCache = new Map<string, Draft>();

export function draftRulesOnly(questionId: string): Draft | null {
  const q = getQuestion(questionId);
  const p = q && getProduct(q.product_id);
  if (!q || !p) return null;
  return draftWithRules(q, p).draft;
}

export async function draftReply(questionId: string, opts: { fresh?: boolean } = {}): Promise<Draft | null> {
  const q = getQuestion(questionId);
  const p = q && getProduct(q.product_id);
  if (!q || !p) return null;

  const rules = draftWithRules(q, p);
  if (engineMode() === "rules") return rules.draft;

  if (!opts.fresh && claudeCache.has(questionId)) return claudeCache.get(questionId)!;
  try {
    const draft = await draftWithClaude(q, p, rules);
    claudeCache.set(questionId, draft);
    return draft;
  } catch (err) {
    let note: string;
    if (err instanceof ClaudeDraftRejected) note = `AI draft rejected by guardrail: ${err.message}. Showing the rule-based draft.`;
    else if (err instanceof Anthropic.AuthenticationError) note = "Claude API key was rejected. Showing the rule-based draft.";
    else if (err instanceof Anthropic.RateLimitError) note = "Claude is rate-limited right now. Showing the rule-based draft.";
    else if (err instanceof Anthropic.APIError) note = `Claude API error (${err.status ?? "network"}). Showing the rule-based draft.`;
    else note = "Claude was unavailable. Showing the rule-based draft.";
    return { ...rules.draft, engineNote: note };
  }
}
