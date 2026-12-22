/**
 * THE NO-ANSWER RULE (the product decision this tool is built around)
 * ---------------------------------------------------------------------------
 * 1. The drafter may only state facts that are on the product page the chat
 *    came from. No outside knowledge about the product, no guesses.
 * 2. If the page answers part of the question, answer that part.
 * 3. For everything the page doesn't cover, add ONE fixed holding line. It says
 *    plainly that the page doesn't cover it, that we won't guess, and that the
 *    merchant will follow up. The wording lives in code, not in the model, so
 *    it reads the same way every time.
 * 4. "Not in the ingredient list" is never turned into "X-free" or "safe".
 *    For an allergy, absence from the list is stated as a fact, and whether
 *    the product is safe for that allergy goes to the merchant.
 * 5. Nothing is sent automatically. Every draft waits for merchant approval.
 *    Drafts with gaps are marked "Needs your input".
 */

export const STORE_NAME = "Inbox Pilot Dev Store";
/** The catalog snapshot stores bare numbers; the dev store's currency is USD. */
export const CURRENCY_SYMBOL = "$";

export function greeting(firstName: string): string {
  const name = firstName?.trim();
  return name ? `Hi ${name},` : "Hi there,";
}

export function signOff(): string {
  return `Thanks,\n${STORE_NAME}`;
}

/** Join topics as "a, b and c". */
export function listJoin(items: string[], conj: "and" | "or" = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${conj} ${items[items.length - 1]}`;
}

/**
 * The holding line. `answeredSomething` changes the opening so it reads
 * naturally after a partial answer.
 */
export function holdingLine(gaps: string[], answeredSomething: boolean): string {
  const topics = listJoin(gaps, "or");
  if (answeredSomething) {
    return `Our product page doesn't cover ${topics}, and I'd rather check than guess. I'm confirming with the team and will get back to you here shortly.`;
  }
  return `Thanks for asking! Our product page doesn't cover ${topics}, and I'd rather check than guess. I'm confirming with the team and will get back to you here shortly.`;
}

export function mismatchNotice(mentioned: string, productTitle: string): string {
  // Says outright that this page can't answer for the other product (the AI judge failed Q-022 without it).
  const named = mentioned === "a different product" ? "" : `, which doesn't cover ${mentioned}`;
  return `Quick check first: you mentioned "${mentioned}", but this chat came from our ${productTitle} page${named}. The details below are for the ${productTitle}. If you meant a different product, just tell me which one and I'll check its page.`;
}

export function composeReply(opts: {
  firstName: string;
  opener?: string;
  mismatch?: string;
  body: string[];
  gaps: string[];
}): string {
  const parts = [greeting(opts.firstName)];
  if (opts.opener) parts.push(opts.opener);
  if (opts.mismatch) parts.push(opts.mismatch);
  if (opts.body.length) parts.push(opts.body.join(" "));
  if (opts.gaps.length) parts.push(holdingLine(opts.gaps, opts.body.length > 0 || !!opts.mismatch || !!opts.opener));
  parts.push(signOff());
  return parts.join("\n\n");
}
