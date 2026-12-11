/**
 * Which AI service writes the drafts. Read from environment variables, which
 * you set in `.env.local` (git-ignored, so the key never reaches GitHub).
 *
 *   OPENROUTER_API_KEY  -> Claude through OpenRouter (checked first)
 *   ANTHROPIC_API_KEY   -> Claude through Anthropic's API directly
 *   neither             -> no AI; the offline rule-based drafter runs
 */
export type AiProvider =
  | { kind: "openrouter"; apiKey: string; model: string }
  | { kind: "anthropic"; model: string };

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";
export const DEFAULT_OPENROUTER_MODEL = "anthropic/claude-opus-5.5";
export const ANTHROPIC_MODEL = "claude-opus-5-5";

export function aiProvider(): AiProvider | null {
  if (process.env.DRAFTER_ENGINE === "rules") return null;

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return { kind: "openrouter", apiKey: openRouterKey, model: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL };
  }

  // DRAFTER_ENGINE=claude covers signing in with `ant auth login` instead of a key.
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.DRAFTER_ENGINE === "claude") {
    return { kind: "anthropic", model: ANTHROPIC_MODEL };
  }
  return null;
}

export function providerLabel(p: AiProvider): string {
  return p.kind === "openrouter" ? `Claude via OpenRouter (${p.model})` : `Claude (${p.model})`;
}
