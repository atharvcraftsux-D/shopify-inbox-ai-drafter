import Anthropic from "@anthropic-ai/sdk";

/**
 * Shared OpenRouter plumbing for the drafter and the judge. OpenRouter accepts
 * Anthropic-style requests at https://openrouter.ai/api, so the official
 * Anthropic SDK talks to it; only the address and the key differ.
 */
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

/**
 * Room for the model's thinking plus a short JSON reply. OpenRouter reserves
 * credit for the full amount up front, so a small cap keeps requests
 * affordable on a low balance. A reply that hits the cap is rejected and the
 * rule-based draft is shown.
 */
export const DEFAULT_MAX_TOKENS = 1500;

const clients = new Map<string, Anthropic>();

/**
 * One client per key + app title. The title shows in your OpenRouter activity log.
 * maxRetries 0 turns off the SDK's own quick retries, for callers (the judge)
 * that run their own retry schedule.
 */
export function openRouterClient(apiKey: string, appTitle: string, opts: { maxRetries?: number } = {}): Anthropic {
  const cacheKey = `${appTitle}:${opts.maxRetries ?? "default"}:${apiKey}`;
  let client = clients.get(cacheKey);
  if (!client) {
    client = new Anthropic({
      apiKey: null,
      authToken: apiKey,
      baseURL: OPENROUTER_BASE_URL,
      defaultHeaders: { "X-OpenRouter-Title": appTitle },
      ...(opts.maxRetries === undefined ? {} : { maxRetries: opts.maxRetries }),
    });
    clients.set(cacheKey, client);
  }
  return client;
}

export type ModelReply = { stop_reason: string | null; content: Array<{ type: string; text?: string }> };

/**
 * Asks for JSON matching `schema`. The schema is always written into the prompt,
 * because some models (e.g. free non-Claude ones) may ignore the
 * structured-output option rather than reject it. The option is also sent; if
 * the route rejects it (400), the request is repeated without it. The caller
 * still validates the result.
 */
export async function askForJson(
  client: Anthropic,
  opts: {
    model: string;
    system: string;
    user: string;
    schema: Record<string, unknown>;
    maxTokens?: number;
    /** false: the schema goes in the prompt only (e.g. a JSON array, which the structured-output option doesn't take). */
    structured?: boolean;
    timeoutMs?: number;
  },
): Promise<ModelReply> {
  const shape = opts.schema.type === "array" ? "a JSON array" : "a JSON object";
  const instructions = `\n\nReply with ONLY ${shape}, no other text and no code fences, matching this JSON Schema:\n${JSON.stringify(opts.schema)}`;
  const base = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    system: [{ type: "text" as const, text: opts.system + instructions, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: opts.user }],
  };
  const reqOpts = opts.timeoutMs ? { timeout: opts.timeoutMs } : undefined;
  if (opts.structured === false) return client.messages.create(base, reqOpts);
  try {
    return await client.messages.create({ ...base, output_config: { format: { type: "json_schema", schema: opts.schema } } }, reqOpts);
  } catch (err) {
    if (!(err instanceof Anthropic.BadRequestError)) throw err;
    return client.messages.create(base, reqOpts);
  }
}

export function replyText(reply: ModelReply): string {
  return reply.content.flatMap((blk) => (blk.type === "text" && blk.text ? [blk.text] : [])).join("");
}

/** Pulls the JSON object (or, with open "[", array) out of a reply, tolerating code fences or stray text. */
export function extractJson(text: string, open: "{" | "[" = "{"): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf(open);
    const end = trimmed.lastIndexOf(open === "{" ? "}" : "]");
    if (start === -1 || end <= start) throw new Error("no JSON object found");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

/** What kind of failure it was: a run that hits one of the first three should stop, not keep sending requests. */
export type ApiErrorKind = "rate_limit" | "key" | "credits" | "other";

export function apiErrorKind(err: unknown): ApiErrorKind {
  if (err instanceof Anthropic.RateLimitError) return "rate_limit";
  if (err instanceof Anthropic.AuthenticationError) return "key";
  if (err instanceof Anthropic.APIError && err.status === 402) return "credits";
  return "other";
}

/** A short, merchant-readable reason for an API failure. */
export function apiErrorNote(err: unknown, service: string, model: string): string {
  if (err instanceof Anthropic.AuthenticationError) return `${service} key was rejected. Check the key in .env.local.`;
  if (err instanceof Anthropic.APIError && err.status === 402) return `${service} account doesn't have enough credits for this request. Add credits at openrouter.ai/settings/credits.`;
  if (err instanceof Anthropic.RateLimitError) return `${service} is rate-limited right now.`;
  if (err instanceof Anthropic.NotFoundError) return `${service} doesn't recognise the model "${model}".`;
  if (err instanceof Anthropic.APIError) return `${service} error (${err.status ?? "network"}).`;
  return `${service} was unavailable.`;
}
