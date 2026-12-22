import { PAGE_FIELDS, type Product } from "../data";
import type { Evidence } from "./types";

/**
 * Guardrails applied to every AI-written draft before a merchant sees it.
 * If any check fails, the AI draft is thrown away and the rule-based draft
 * is shown instead. The merchant never sees an unverified answer.
 */

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** Every quote must appear word for word in the page field it names. */
export function checkEvidence(evidence: Evidence[], p: Product): string | null {
  for (const e of evidence) {
    if (!PAGE_FIELDS.includes(e.field)) return `unknown field "${e.field}"`;
    const quote = norm(e.quote).replace(/^"|"$/g, "");
    if (!quote) return "empty quote";
    if (!norm(p[e.field]).includes(quote)) return `quote not found in ${e.field}: "${e.quote}"`;
  }
  return null;
}

function numbersIn(s: string): number[] {
  return [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

/** Every number in the answer (prices, sizes, minutes, SPF) must be on the page. */
export function checkNumbers(answer: string, p: Product): string | null {
  const pageNums = new Set(numbersIn(PAGE_FIELDS.map((f) => p[f]).join(" ")));
  for (const n of numbersIn(answer)) {
    if (!pageNums.has(n)) return `number ${n} is not on the product page`;
  }
  return null;
}

// Assurances the drafter must never give unless the page itself says them.
const ASSURANCES: RegExp[] = [
  /nut[- ]free/i,
  /peanut[- ]free/i,
  /allergen[- ]free/i,
  /hypoallergenic/i,
  /\bsafe\b/i,
  /\bvegan\b/i,
  /cruelty[- ]free/i,
  /in stock/i,
  /\bships?\b/i,
  /free shipping/i,
  /\brefund/i,
  /dermatologist/i,
  /pregnan/i,
];
const NEGATION = /(n't|\bnot\b|\bno\b|never|cannot|can't|unable)[^.!?]{0,40}$/i;

/** Blocks unbacked assurances like "it's nut-free" or "safe for your baby". */
export function checkAssurances(answer: string, p: Product): string | null {
  const page = PAGE_FIELDS.map((f) => p[f]).join(" ");
  for (const re of ASSURANCES) {
    const g = new RegExp(re.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = g.exec(answer))) {
      if (re.test(page)) continue; // the page itself says it
      const before = answer.slice(Math.max(0, m.index - 60), m.index);
      if (NEGATION.test(before)) continue; // "we can't call it nut-free"
      return `unbacked assurance "${m[0]}"`;
    }
  }
  // Coconut, shea, argan and apricot kernel count as nuts under some allergy
  // rules, so "no nut oils" is misleading when the list has any of them
  // (found by the AI judge on Q-024).
  if (NUT_LIKE_INCI.test(p.ingredient_list) && NO_NUT_OILS.test(answer)) {
    return "says there are no nut oils, but the list has coconut, shea, argan or apricot";
  }
  // Where an ingredient comes from is outside knowledge unless the page says it
  // (found by the AI judge on Q-051: "can be made from coconut").
  const source = SOURCE_CLAIM.exec(answer);
  if (source && !SOURCE_CLAIM.test(page)) return `says where an ingredient comes from ("${source[0]}"), which the page doesn't`;
  return null;
}

const SOURCE_CLAIM = /\b(can be|is|are|usually|often|typically) (made|derived|sourced) from\b/i;

const NUT_LIKE_INCI = /Cocos Nucifera|Butyrospermum|Argania|Prunus Armeniaca/i;
const NO_NUT_OILS = /\b(no|any|without)\b[^.]{0,30}\bnut (oils?|extracts?|ingredients?)\b/i;
