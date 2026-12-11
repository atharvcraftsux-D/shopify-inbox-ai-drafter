import type { PageField } from "../fields";

/** How much of the shopper's question the product page could answer. */
export type Coverage = "full" | "partial" | "none";

/**
 * Risk flags shown to the merchant. They never block a draft. They tell the
 * merchant where to look hardest before approving.
 */
export type Flag =
  | "product_mismatch" // shopper named a different product from the page the chat came from
  | "allergy" // shopper mentioned an allergy or reaction
  | "health" // pregnancy, babies, medical advice
  | "order_issue"; // damaged order, refund: an action, not just an answer

/** A verbatim quote from one product-page field that backs a sentence in the reply. */
export interface Evidence {
  field: PageField;
  quote: string;
}

export interface Draft {
  questionId: string;
  productId: string;
  /** Full message as it would be sent: greeting, answer, holding line, sign-off. */
  reply: string;
  coverage: Coverage;
  /** Short topics the page does NOT answer. The merchant must follow up on these. */
  gaps: string[];
  flags: Flag[];
  /** What the shopper called the product, when it doesn't match the page. */
  mentionedProduct?: string;
  evidence: Evidence[];
  engine: "rules" | "claude";
  /** Why the engine fell back, if it did. */
  engineNote?: string;
}
