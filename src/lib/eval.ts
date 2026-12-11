import { getProduct, getQuestions, splitIngredients, type Product, type Question } from "./data";
import { CONCEPTS, FRAGRANCE_INCI } from "./drafter/ingredients";
import { draftWithRules, NUT_WORD } from "./drafter/rules";
import type { Draft } from "./drafter/types";

/**
 * Offline evaluation of the rule-based drafter against the labelled question
 * set. It also checks the answer key itself: each expected_answer_note is
 * compared with the real product page, because a key that contradicts the
 * page would reward a drafter for making things up.
 */

export interface EvalRow {
  question: Question;
  product: Product;
  draft: Draft;
  /** CSV label: can the page answer the question? */
  labelAnswerable: boolean;
  /** Drafter: did it answer fully from the page? */
  drafterAnswerable: boolean;
  /** Places where the CSV's expected_answer_note contradicts the product page. */
  keyConflicts: string[];
}

const SILENT = /^not in|neither includes|is silent|page is silent|no .* field|cannot confirm|has no|does not (mention|state|show|describe)|makes no|page does not|page has no|lists no shipping|no certification|no returns|no restock/i;

export function answerKeyConflicts(q: Question, p: Product): string[] {
  const note = q.expected_answer_note;
  const out: string[] = [];
  const entries = splitIngredients(p.ingredient_list);
  const pageText = `${p.description} ${p.allergen_statement} ${p.usage_instructions}`;
  const claims = !SILENT.test(note);

  // 1. Ingredients the note says are listed
  if (claims && /includes|is present|present|contains|confirmed/i.test(note)) {
    for (const c of CONCEPTS) {
      if (c.inci.test(note) && !entries.some((e) => c.inci.test(e))) {
        out.push(`Note says the ingredient list includes ${c.label}; this page's list doesn't.`);
      }
    }
  }
  // 2. "Parfum listed without components"
  if (/parfum/i.test(note) && /listed|lists|shows/i.test(note) && !entries.some((e) => FRAGRANCE_INCI.test(e))) {
    out.push("Note says the page lists Parfum; this page's ingredient list has no Parfum or fragrance.");
  }
  // 3. Free-from claims the note says the page makes
  if (/states? fragrance-free|says fragrance-free|lists fragrance-free/i.test(note) && !/fragrance-free|free from fragrance/i.test(pageText)) {
    out.push("Note says the page states fragrance-free; it doesn't.");
  }
  if (/(states|lists|says) paraben-free|page lists paraben-free/i.test(note) && !/paraben/i.test(pageText)) {
    out.push("Note says the page states paraben-free; it doesn't.");
  }
  if (/no added essential oils/i.test(note) && !/essential oil/i.test(pageText)) {
    out.push("Note says the page states no added essential oils; it doesn't.");
  }
  // 4. Allergen statement claims
  if (/allergen_statement (gives|says|has)[^;]*(nut|facility|trace)/i.test(note) && !NUT_WORD.test(p.allergen_statement)) {
    out.push(`Note says the allergen statement warns about nuts; this page's statement is "${p.allergen_statement || "(empty)"}".`);
  }
  // 5. Price and size
  for (const m of note.matchAll(/(\d+\.\d{2})/g)) {
    if (Number(m[1]) !== Number(p.price)) out.push(`Note gives price ${m[1]}; this page's price is ${p.price}.`);
  }
  if (p.product_type !== "Gift Set") {
    const pageSize = p.size.replace(/\s/g, "").toLowerCase();
    for (const m of note.matchAll(/(\d+(?:\.\d+)?)\s?(ml|g)\b/gi)) {
      if (/\bno\s+$/i.test(note.slice(0, m.index))) continue; // "no 60ml size is offered"
      if (`${m[1]}${m[2]}`.toLowerCase() !== pageSize) out.push(`Note gives size ${m[0]}; this page's size is ${p.size}.`);
    }
  }
  // 6. Usage claims
  const usage = p.usage_instructions.toLowerCase();
  const usageClaims: [RegExp, RegExp, string][] = [
    [/twice daily|twice a day/i, /twice/, "twice daily"],
    [/patch test/i, /patch test/, "a patch test"],
    [/pumps?/i, /pump/, "pumps"],
    [/before moisturi/i, /before moisturi/, "applying before moisturiser"],
    [/scalp/i, /scalp/, "scalp use"],
    [/face and body only/i, /face and body/, "face and body only"],
    [/damp skin/i, /damp/, "damp skin"],
    [/rinse off if preferred/i, /if preferred/, "rinse off if preferred"],
  ];
  if (claims && /usage|says|field/i.test(note)) {
    for (const [noteRe, pageRe, label] of usageClaims) {
      if (noteRe.test(note) && !pageRe.test(usage)) out.push(`Note says the directions mention ${label}; this page's directions don't.`);
    }
  }
  return [...new Set(out)];
}

export function runEval(): { rows: EvalRow[]; summary: EvalSummary } {
  const rows: EvalRow[] = getQuestions().map((q) => {
    const product = getProduct(q.product_id)!;
    const draft = draftWithRules(q, product).draft;
    return {
      question: q,
      product,
      draft,
      labelAnswerable: q.answerable_from_page.trim().toLowerCase() === "true",
      drafterAnswerable: draft.coverage === "full",
      keyConflicts: answerKeyConflicts(q, product),
    };
  });
  return { rows, summary: summarize(rows) };
}

export interface EvalSummary {
  total: number;
  coverage: Record<Draft["coverage"], number>;
  flags: Record<string, number>;
  agree: number;
  rowsWithKeyConflicts: number;
  disagreeExplained: number;
  holdingLineCount: number;
}

function summarize(rows: EvalRow[]): EvalSummary {
  const coverage = { full: 0, partial: 0, none: 0 };
  const flags: Record<string, number> = {};
  let agree = 0;
  let disagreeExplained = 0;
  for (const r of rows) {
    coverage[r.draft.coverage]++;
    r.draft.flags.forEach((f) => (flags[f] = (flags[f] ?? 0) + 1));
    if (r.labelAnswerable === r.drafterAnswerable) agree++;
    else if (r.keyConflicts.length || r.draft.flags.includes("product_mismatch")) disagreeExplained++;
  }
  return {
    total: rows.length,
    coverage,
    flags,
    agree,
    rowsWithKeyConflicts: rows.filter((r) => r.keyConflicts.length).length,
    disagreeExplained,
    holdingLineCount: rows.filter((r) => r.draft.gaps.length).length,
  };
}
