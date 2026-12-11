import Anthropic from "@anthropic-ai/sdk";
import { getProduct, getQuestion } from "../data";
import { ClaudeDraftRejected, draftWithClaude } from "./claude";
import { aiProvider, providerLabel } from "./provider";
import { draftWithRules } from "./rules";
import type { Draft } from "./types";

export type EngineMode = "claude" | "rules";

/**
 * Claude writes the drafts when an OpenRouter or Anthropic key is configured
 * (see provider.ts). Otherwise the offline rule-based drafter runs, so the
 * app works for anyone who clones it.
 */
export function engineMode(): EngineMode {
  return aiProvider() ? "claude" : "rules";
}

export function engineLabel(): string {
  const provider = aiProvider();
  return provider ? `${providerLabel(provider)} + page-quote checks` : "Offline rules (no API key set)";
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
  const provider = aiProvider();
  if (!provider) return rules.draft;

  if (!opts.fresh && claudeCache.has(questionId)) return claudeCache.get(questionId)!;
  const service = provider.kind === "openrouter" ? "OpenRouter" : "Claude API";
  try {
    const draft = await draftWithClaude(q, p, rules, provider);
    claudeCache.set(questionId, draft);
    return draft;
  } catch (err) {
    let note: string;
    if (err instanceof ClaudeDraftRejected) note = `AI draft rejected by guardrail: ${err.message}.`;
    else if (err instanceof Anthropic.AuthenticationError) note = `${service} key was rejected. Check the key in .env.local.`;
    else if (err instanceof Anthropic.APIError && err.status === 402) note = `${service} account is out of credits.`;
    else if (err instanceof Anthropic.RateLimitError) note = `${service} is rate-limited right now.`;
    else if (err instanceof Anthropic.NotFoundError) note = `${service} doesn't recognise the model "${provider.model}".`;
    else if (err instanceof Anthropic.APIError) note = `${service} error (${err.status ?? "network"}).`;
    else note = `${service} was unavailable.`;
    console.warn(`[drafter] ${questionId}: ${note}`, err instanceof Error ? err.message : err);
    return { ...rules.draft, engineNote: `${note} Showing the rule-based draft.` };
  }
}
