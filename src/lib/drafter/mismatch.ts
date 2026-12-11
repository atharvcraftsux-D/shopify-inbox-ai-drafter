import type { Product } from "../data";

/**
 * Detects when the shopper names a product that isn't the one whose page the
 * chat came from (e.g. "the body butter" from the Rose Lip Balm page).
 * A wrong product means a wrong answer, so these drafts get flagged and the
 * reply asks the shopper to confirm.
 */

// Ingredient phrases that contain product nouns ("coconut oil", "shea butter").
const INGREDIENT_PHRASES = [
  /\b(coco?n+ut|almond|argan|lavender|jojoba|rosehip|castor|tea tree|essential|sunflower|apricot(?: kernel)?|macadamia|peppermint|orange|lemon|grape ?seed|carrot seed|vitamin e)\s+oils?\b/g,
  /\b(shea|cocoa|cacao)\s+butter\b/g,
];

type Fit = (p: Product, hay: string) => boolean;
const byType = (...types: string[]): Fit => (p) => types.includes(p.product_type);
const byHay = (word: string): Fit => (_p, hay) => new RegExp(`\\b${word}`).test(hay);
const never: Fit = () => false;

// Longer phrases first; a matched span is masked so shorter nouns can't re-match it.
const NOUNS: { re: RegExp; fits: Fit }[] = [
  { re: /lip balm|lip one|lip product|lip stuff/, fits: byType("Lip Balm") },
  { re: /body butter/, fits: byHay("body butter") },
  { re: /cleansing balm|cleansing oil/, fits: never },
  { re: /eye cream|night cream|hand cream|scalp oil|scalp treatment|body scrub|scrub/, fits: never },
  { re: /bar soap|soap|cleansing bar/, fits: byHay("bar") },
  { re: /face oil/, fits: byType("Serum", "Body Oil") },
  { re: /body oil/, fits: byType("Body Oil") },
  { re: /body lotion|lotion|moisturi[sz]er/, fits: byType("Moisturizer") },
  { re: /serum/, fits: byType("Serum") },
  { re: /toner|face mist/, fits: byType("Toner") },
  { re: /mask/, fits: byType("Mask") },
  { re: /sunscreen|sunblock|spf/, fits: byType("Sunscreen") },
  { re: /cleanser/, fits: byType("Cleanser") },
  { re: /gift set/, fits: byType("Gift Set") },
  { re: /stick(?! to| with| it)/, fits: byHay("stick") },
  { re: /gel/, fits: byHay("gel") },
  { re: /cream/, fits: (p, hay) => p.product_type === "Moisturizer" || /cream/.test(hay) },
  { re: /balm/, fits: byHay("balm") },
];

// A word right before the noun that names a variant ("rose balm", "night balm").
const QUALIFIERS = new Set([
  "rose", "lavender", "vanilla", "honey", "peppermint", "citrus", "calendula", "arnica", "charcoal",
  "oat", "rosehip", "night", "hand", "heel", "baby", "whipped", "calming", "sleep", "tinted", "sport",
  "mineral", "gentle", "cracked", "healing", "muscle", "berry", "eye", "scalp", "body", "face",
  "almond", "aloe", "jojoba", "niacinamide", "hyaluronic", "ceramide", "kaolin", "clay", "witch",
  "retinol-free", "brightening", "clarifying", "hydrating", "cleansing",
]);

// Words showing the shopper means some other product, not this one.
const NOT_THIS = new Set(["other", "another", "every", "any", "most", "scented", "some", "those", "these", "brand"]);

export interface MismatchResult {
  mismatch: boolean;
  /** e.g. "the body butter" */
  mentioned?: string;
}

export function detectMismatch(rawText: string, p: Product): MismatchResult {
  let text = rawText.toLowerCase().replace(/[’`]/g, "'");
  if (text.includes(p.product_id.toLowerCase())) return { mismatch: false };
  for (const re of INGREDIENT_PHRASES) text = text.replace(re, " ");

  const hay = `${p.title} ${p.product_type} ${p.size}`.toLowerCase();
  const variantHay = `${p.title} ${p.size} ${p.description}`.toLowerCase();

  const mentions: { phrase: string; fits: boolean; index: number }[] = [];
  for (const noun of NOUNS) {
    const re = new RegExp(`(?:([\\w-]+)\\s+)?\\b(${noun.re.source})(s?)\\b`, "g");
    text = text.replace(re, (whole: string, prev: string | undefined, phrase: string, plural: string, offset: number) => {
      const before = prev ?? "";
      // Plurals ("wax in balms") and "another brand's cream" talk about products in general.
      if (plural || NOT_THIS.has(before)) return " ".repeat(whole.length);
      let fits = noun.fits(p, hay);
      let label = phrase;
      if (before && QUALIFIERS.has(before)) {
        label = `${before} ${phrase}`;
        if (!new RegExp(`\\b${before}\\b`).test(variantHay)) fits = false;
      }
      mentions.push({ phrase: label, fits, index: offset });
      return " ".repeat(whole.length);
    });
  }
  if (mentions.length === 0 || mentions.some((m) => m.fits)) return { mismatch: false };
  mentions.sort((a, b) => a.index - b.index);
  return { mismatch: true, mentioned: `the ${mentions[0].phrase}` };
}
