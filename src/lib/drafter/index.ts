import { getProduct, getQuestion } from "../data";
import { apiErrorNote } from "../openrouter";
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
  if (provider) return `${providerLabel(provider)} + page-quote checks`;
  return process.env.DRAFTER_ENGINE === "rules"
    ? "Offline rules (DRAFTER_ENGINE=rules)"
    : "Offline rules (no API key set)";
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
    const note =
      err instanceof ClaudeDraftRejected
        ? `AI draft rejected by guardrail: ${err.message}.`
        : apiErrorNote(err, service, provider.model);
    console.warn(`[drafter] ${questionId}: ${note}`, err instanceof Error ? err.message : err);
    return { ...rules.draft, engineNote: `${note} Showing the rule-based draft.` };
  }
}
