import { splitIngredients, type PageField, type Product, type Question } from "../data";
import {
  CONCEPTS,
  ESSENTIAL_OIL_INCI,
  FRAGRANCE_INCI,
  PRESERVATIVE_INCI,
  type Concept,
} from "./ingredients";
import { detectMismatch } from "./mismatch";
import { composeReply, CURRENCY_SYMBOL, listJoin, mismatchNotice } from "./policy";
import type { Draft, Evidence, Flag } from "./types";

/**
 * Offline, rule-based drafter. Every sentence it writes is built from a field
 * of the one product page, and every sentence carries the page quote behind it.
 * When a question needs something the page doesn't have, it adds a "gap" for
 * the merchant instead of writing an answer.
 */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Words that, right after an ingredient word, mean it's naming a product ("lavender balm").
const PRODUCT_WORD_AFTER =
  /^\s+(balm|scrub|cream|lotion|serum|mask|toner|cleanser|gel|soap|bar|set|stick|mist|spray|lip|milk|body|face|night|sleep|healing|muscle)\b/;

class DraftBuilder {
  body: string[] = [];
  gaps: string[] = [];
  evidence: Evidence[] = [];
  flags = new Set<Flag>();
  opener?: string;

  say(sentence: string, ...ev: Evidence[]) {
    if (!this.body.includes(sentence)) this.body.push(sentence);
    for (const e of ev) {
      if (e.quote && !this.evidence.some((x) => x.field === e.field && x.quote === e.quote)) this.evidence.push(e);
    }
  }
  gap(topic: string) {
    if (!this.gaps.includes(topic)) this.gaps.push(topic);
  }
}

const ev = (field: PageField, quote: string): Evidence => ({ field, quote });

function money(price: string) {
  const n = Number(price);
  return Number.isFinite(n) ? `${CURRENCY_SYMBOL}${n.toFixed(2)}` : price;
}

function parseSize(size: string): { num: number; unit: string } | null {
  const m = size.trim().match(/^(\d+(?:\.\d+)?)\s?(ml|g)$/i);
  return m ? { num: Number(m[1]), unit: m[2].toLowerCase() } : null;
}

/** The sentence of a field that contains a match, for quoting. */
function sentenceWith(text: string, re: RegExp): string | null {
  const sentences = text.match(/[^.!?]+[.!?]?/g) ?? [];
  const hit = sentences.find((s) => re.test(s));
  return hit ? hit.trim() : null;
}

/** Ingredient concepts the shopper is asking about (not ones used as product names). */
function askedConcepts(text: string): Concept[] {
  const out: Concept[] = [];
  for (const c of CONCEPTS) {
    const re = new RegExp(c.ask.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const after = text.slice(m.index + m[0].length);
      if (!PRODUCT_WORD_AFTER.test(after)) {
        out.push(c);
        break;
      }
    }
  }
  return out;
}

const NUMBER_WORDS: Record<string, number> = {
  ten: 10, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, fifty: 50,
};

export const NUT_WORD = /\bnuts?\b|tree[- ]nuts?|peanuts?/i;

const COUNTRIES = ["canada", "norway", "the uk", "uk", "australia", "germany", "france", "ireland", "mexico", "europe"];

export interface RuleAnalysis {
  draft: Draft;
  /** Gaps that no product page could ever answer (shipping, stock, returns...). */
  hardGaps: string[];
}

export function draftWithRules(q: Question, p: Product): RuleAnalysis {
  const raw = q.question_text;
  const t = raw.toLowerCase().replace(/[’`]/g, "'");
  const b = new DraftBuilder();
  const hardGaps: string[] = [];
  const hard = (topic: string) => {
    b.gap(topic);
    if (!hardGaps.includes(topic)) hardGaps.push(topic);
  };

  const title = p.title;
  const entries = splitIngredients(p.ingredient_list);
  const findEntries = (re: RegExp) => entries.filter((e) => re.test(e));
  const stmt = p.allergen_statement;
  const pageText = `${p.description} ${p.allergen_statement} ${p.usage_instructions}`;

  // ---------- context ----------
  const allergy = /allerg|hives|anaphyla|epipen|can'?t risk|\breact(s|ed|ion)?\b(?! well)|issues with/.test(t);
  if (allergy) b.flags.add("allergy");

  const mm = detectMismatch(raw, p);
  if (mm.mismatch) b.flags.add("product_mismatch");

  // ---------- topics no product page covers ----------
  const damaged = /\b(arrived|came|showed up|was|is)\s+(cracked|broken|damaged|smashed|leaking)|\bleak(ed|ing)\b|\bdamaged\b|\bsmashed\b/.test(t);
  const durationAsked = /how long (does|will|would) [^?.!]*last|how many weeks|weeks per bottle/.test(t);
  if (damaged) {
    b.flags.add("order_issue");
    b.opener = "I'm so sorry your order arrived damaged.";
    hard("how we'll put this right (a replacement or refund)");
  } else if (/refund|\breturn|send it back|exchange/.test(t)) {
    b.flags.add("order_issue");
    hard("returns and refunds");
  }
  if (/\bship|deliver|postage/.test(t)) {
    const country = COUNTRIES.find((c) => new RegExp(`\\b${c}\\b`).test(t)) ?? (/toronto/.test(t) ? "canada" : undefined);
    if (country) hard(`shipping to ${country === "uk" || country === "the uk" ? "the UK" : cap(country)} and delivery times`);
    else if (/free/.test(t)) hard("free-shipping thresholds");
    else hard("shipping costs and delivery times");
  }
  if (/in stock|sold out|restock|back in stock|out of stock|available (right )?now/.test(t)) hard("stock levels and restock dates");
  if (/pregnan|breastfe|nursing/.test(t)) {
    b.flags.add("health");
    hard("use during pregnancy");
  }
  if (/cruelty|tested on animals|animal testing|certif/.test(t)) hard(/vegan/.test(t) ? "cruelty-free and vegan certification" : "cruelty-free certification");
  if (durationAsked) hard("how long a bottle typically lasts");
  const orderIssue = b.flags.has("order_issue");
  if (/discount|\bdeal\b|promo|coupon|cheaper if|buy two|two at once|bundle|multi-?buy/.test(t)) hard("multi-buy discounts");
  if (/production line|same line|same equipment/.test(t)) hard("whether it shares production lines with peanut products");
  if (/refill/.test(t)) hard("whether we sell a refill");
  if (/travel size|smaller size|trial size|\bmini\b/.test(t)) hard("whether there's a smaller travel size");

  // ---------- ingredient presence ----------
  const concepts = askedConcepts(t);
  const nutAsked = /\bnuts?\b|nut[- ]free|tree ?nuts?|peanuts?/.test(t) || (allergy && concepts.some((c) => c.kind === "tree_nut" || c.kind === "peanut"));
  const mentioned = new Set<string>();
  let stmtQuoted = false;

  for (const c of concepts) {
    if (c.kind === "free_from" || c.kind === "fragrance_component") continue;
    if (nutAsked && (c.kind === "tree_nut" || c.kind === "peanut")) continue; // nut block covers these
    const found = findEntries(c.inci);
    if (found.length) {
      found.forEach((f) => mentioned.add(f));
      b.say(`Yes, the ${title} contains ${c.label}: the ingredient list includes ${listJoin(found)}.`, ...found.map((f) => ev("ingredient_list", f)));
      // A shopper who reacts to something needs the page's allergen note too (e.g. lanolin "from sheep's wool").
      if (allergy && !stmtQuoted && found.some((f) => stmt.toLowerCase().includes(f.toLowerCase().split(" (")[0]))) {
        b.say(`The page's allergen note says: "${stmt}"`, ev("allergen_statement", stmt));
        stmtQuoted = true;
      }
      if (/where (is it )?in the list|near the top|down the bottom|how much is in/.test(t)) {
        const i = entries.indexOf(found[0]);
        b.say(`It's ingredient ${i + 1} of ${entries.length} on the list.`, ev("ingredient_list", p.ingredient_list));
      }
      continue;
    }
    const sources = c.possibleSources ? findEntries(c.possibleSources) : [];
    if (sources.length && allergy) {
      b.say(
        // Where an ingredient comes from isn't on the page, so ask the merchant instead of saying it "can be made from" X.
        `${cap(c.label)} isn't named in the ${title}'s ingredient list.`,
        ev("ingredient_list", p.ingredient_list),
      );
      b.gap(`whether the ${listJoin(sources)} in it comes from ${c.label}`);
      continue;
    }
    b.say(`${cap(c.label)} isn't in the ${title}'s ingredient list.`, ev("ingredient_list", p.ingredient_list));
    // Cross-contact only matters for true allergens (nuts, coconut, shea, bee and wool products).
    if (allergy && c.kind && ["tree_nut", "peanut", "nut_adjacent", "animal"].includes(c.kind)) {
      b.gap(`whether it's guaranteed ${c.label}-free`);
    }
  }

  // ---------- nuts ----------
  if (nutAsked) {
    b.flags.add("allergy");
    const nutConcepts = CONCEPTS.filter((c) => c.kind === "tree_nut" || c.kind === "peanut");
    const nutEntries = entries.filter((e) => nutConcepts.some((c) => c.inci.test(e)));
    const askedNuts = concepts.filter((c) => c.kind === "tree_nut" || c.kind === "peanut").map((c) => c.label);
    // Coconut, shea, argan and apricot kernel are grouped with nuts by some
    // allergy rules. If any is present, never say "no nut oils": name them and
    // let the merchant decide (found by the AI judge on Q-024).
    const adjacentPresent = CONCEPTS.filter((x) => x.kind === "nut_adjacent" && findEntries(x.inci).length);
    const adjacent: string[] = [];
    const adjLabels = adjacentPresent.map((c) => c.label);
    const adjEv: Evidence[] = [];
    for (const c of CONCEPTS.filter((x) => x.kind === "nut_adjacent")) {
      const adj = findEntries(c.inci).filter((e) => !mentioned.has(e));
      if (adj.length) {
        adj.forEach((e) => mentioned.add(e));
        adjacent.push(`${c.label} (${listJoin(adj)})`);
        adjEv.push(...adj.map((e) => ev("ingredient_list", e)));
      }
    }
    if (nutEntries.length) {
      nutEntries.forEach((e) => mentioned.add(e));
      b.say(`The ${title} does contain nuts: the ingredient list includes ${listJoin(nutEntries)}.`, ...nutEntries.map((e) => ev("ingredient_list", e)));
    } else if (askedNuts.length) {
      b.say(
        `${cap(listJoin(askedNuts))} ${askedNuts.length > 1 ? "aren't" : "isn't"} in the ${title}'s ingredient list${adjacentPresent.length ? "." : ", and neither are any other nut oils or extracts."}`,
        ev("ingredient_list", p.ingredient_list),
      );
    } else if (!adjacentPresent.length) {
      b.say(`The ${title}'s ingredient list doesn't include any nut oils or nut extracts.`, ev("ingredient_list", p.ingredient_list));
    }
    if (adjacent.length) {
      b.say(`${nutEntries.length || askedNuts.length ? "It also contains" : `The ${title} contains`} ${listJoin(adjacent)}.`, ...adjEv);
    }
    if (adjacentPresent.length) {
      b.gap(`whether the ${listJoin(adjLabels)} in it ${adjLabels.length > 1 ? "are" : "is"} a concern for a nut allergy`);
    }
    // Word-bounded: "coconut" must not count as a nut warning.
    const stmtNut = NUT_WORD.test(stmt);
    if (stmtNut) {
      if (!stmtQuoted) b.say(`The page also says: "${stmt}"`, ev("allergen_statement", stmt));
      if (!nutEntries.length) b.say("So we can't describe it as nut-free.");
      if (/peanut/.test(t) && !/peanut/i.test(stmt)) b.gap("whether it's made near peanuts (the page only mentions tree nuts)");
    } else if (!nutEntries.length && !b.gaps.some((g) => g.includes("production lines"))) {
      b.gap("whether it's made in a facility that also handles nuts");
    }
  }

  // ---------- fragrance components (linalool etc.) and essential oils ----------
  const fragrance = findEntries(FRAGRANCE_INCI);
  const oils = findEntries(ESSENTIAL_OIL_INCI);
  const components = concepts.filter((c) => c.kind === "fragrance_component");
  for (const c of components) {
    const found = findEntries(c.inci);
    if (found.length) {
      b.say(`Yes, ${found[0]} is listed in the ${title}'s ingredients.`, ev("ingredient_list", found[0]));
    } else if (fragrance.length) {
      b.say(
        `The ingredient list shows ${fragrance[0]} as a single ingredient without naming what's in it, so I can't confirm ${c.label} from the page.`,
        ev("ingredient_list", fragrance[0]),
      );
      b.gap(`whether the fragrance contains ${c.label}`);
    } else if (oils.length) {
      b.say(`${cap(c.label)} isn't listed on its own, but the ${title} does contain ${listJoin(oils)}.`, ...oils.map((o) => ev("ingredient_list", o)));
      b.gap(`whether the ${listJoin(oils)} contains ${c.label}`);
    } else {
      b.say(`${cap(c.label)} isn't in the ${title}'s ingredient list, and no added fragrance or essential oils are listed.`, ev("ingredient_list", p.ingredient_list));
    }
  }

  const eoAsked = /essential oils?/.test(t);
  const fragranceFreeAsked = !components.length && !eoAsked && /fragrance|perfume|scent|parfum|unscented/.test(t);
  if (eoAsked) {
    const claim = sentenceWith(pageText, /essential oil/i);
    if (oils.length) b.say(`The essential oils listed in the ${title} are: ${listJoin(oils)}.`, ...oils.map((o) => ev("ingredient_list", o)));
    else if (claim) b.say(`The page says: "${claim}"`, ev(p.allergen_statement.includes(claim) ? "allergen_statement" : "description", claim));
    else if (!fragrance.length && !components.length) b.say(`No essential oils or added fragrance are listed in the ${title}'s ingredients.`, ev("ingredient_list", p.ingredient_list));
    if (fragrance.length) {
      b.say(`It also contains ${fragrance[0]}, and the page doesn't list what's in that blend.`, ev("ingredient_list", fragrance[0]));
      b.gap("what's in the fragrance blend");
    }
  }
  if (fragranceFreeAsked) {
    const claim = sentenceWith(pageText, /fragrance-free|free from fragrance|unscented/i);
    if (fragrance.length) {
      b.say(`It isn't fragrance-free: the ingredient list includes ${fragrance[0]}.`, ev("ingredient_list", fragrance[0]));
    } else if (claim) {
      const field: PageField = p.allergen_statement.includes(claim) ? "allergen_statement" : p.description.includes(claim) ? "description" : "usage_instructions";
      b.say(`Yes, the page says: "${claim}"`, ev(field, claim));
    } else {
      b.say(`There's no added fragrance (Parfum) in the ${title}'s ingredient list.`, ev("ingredient_list", p.ingredient_list));
    }
    if (oils.length && !fragrance.length) {
      b.say(`It does contain ${listJoin(oils)}, which has its own scent.`, ...oils.map((o) => ev("ingredient_list", o)));
    }
  }

  // ---------- parabens / preservatives ----------
  if (/paraben/.test(t)) {
    const found = findEntries(/paraben/i);
    if (found.length) b.say(`It does contain parabens: the ingredient list includes ${listJoin(found)}.`, ...found.map((f) => ev("ingredient_list", f)));
    else b.say(`There are no parabens in the ${title}'s ingredient list.`, ev("ingredient_list", p.ingredient_list));
  }
  if (/preservative/.test(t)) {
    const pres = findEntries(PRESERVATIVE_INCI);
    if (pres.length) b.say(`The preservatives on the list are ${listJoin(pres)}.`, ...pres.map((x) => ev("ingredient_list", x)));
    else {
      b.say(`Here's the full ingredient list so you can check: ${p.ingredient_list}.`, ev("ingredient_list", p.ingredient_list));
      // The page doesn't say which ingredients preserve it (found by the AI judge on Q-119).
      b.gap("which of these ingredients act as preservatives");
    }
  }

  // ---------- vegan ----------
  if (/(is|it'?s) (it|this|that)?[^?.!]{0,20}vegan|vegan\?|certified vegan|vegan[- ]certified/.test(t)) {
    const animal = entries.filter((e) => CONCEPTS.some((c) => c.kind === "animal" && c.inci.test(e)));
    if (animal.length) {
      if (animal.every((a) => mentioned.has(a) || b.body.some((s) => s.includes(a)))) b.say("So it isn't vegan.");
      else b.say(`It isn't vegan: it contains ${listJoin(animal)}.`, ...animal.map((a) => ev("ingredient_list", a)));
    } else {
      const already = concepts.some((c) => c.key === "beeswax");
      b.say(
        already
          ? "Honey and lanolin aren't on the list either, but the page doesn't make a vegan claim."
          : `I don't see beeswax, honey or lanolin in the ${title}'s ingredient list, but the page doesn't make a vegan claim.`,
        ev("ingredient_list", p.ingredient_list),
      );
      if (!b.gaps.some((g) => g.includes("vegan"))) b.gap("vegan certification");
    }
  }

  // ---------- price and size ----------
  const priceAsked =
    /price|cost|how much (is|are|does|would|for|'s)\b(?! in)|\$|dollars?|cheap|expensive|worth|value/.test(t);
  const sizeMentions = [...t.matchAll(/(\d+(?:\.\d+)?)\s?(ml|g)\b/g)].map((m) => ({ num: Number(m[1]), unit: m[2] }));
  const sizeAsked = sizeMentions.length > 0 || /size|how big|bigger|smaller|\bbig\b|\bsmall\b|\btub\b|\bjar\b|\bpot\b|\bbottle\b/.test(t);
  const isSet = p.product_type === "Gift Set";
  const pageSize = parseSize(p.size);
  const otherSizes = pageSize
    ? [...new Set(sizeMentions.filter((m) => !(m.num === pageSize.num && m.unit === pageSize.unit)).map((m) => `${m.num} ${m.unit}`))]
    : [];
  // An order problem is about the order, not the product's size or directions.
  if (priceAsked) {
    b.say(
      isSet ? `The ${title} is ${money(p.price)} and includes ${p.size}.` : `The ${title} is ${money(p.price)} for ${p.size}.`,
      ev("price", p.price),
      ev("size", p.size),
    );
    const under = t.match(/under (\$?\d+|twenty five|ten|fifteen|twenty|thirty|forty|fifty)/);
    const limit = under ? (NUMBER_WORDS[under[1]] ?? Number(under[1].replace("$", ""))) : NaN;
    if (Number.isFinite(limit) && limit > 0) {
      b.say(Number(p.price) < limit ? `So yes, it's under ${CURRENCY_SYMBOL}${limit}.` : `So no, it's not under ${CURRENCY_SYMBOL}${limit}.`, ev("price", p.price));
    }
    if (otherSizes.length) b.say(`That's the only size this page lists, so I don't see a ${listJoin(otherSizes, "or")} option here.`, ev("size", p.size));
  } else if (otherSizes.length && !orderIssue) {
    b.say(`This page lists just one size, ${p.size}, so I don't see a ${listJoin(otherSizes, "or")} option here.`, ev("size", p.size));
  } else if (sizeAsked && !orderIssue) {
    b.say(isSet ? `The ${title} includes ${p.size}.` : `The ${title} comes in ${p.size}.`, ev("size", p.size));
  }
  if (pageSize && priceAsked && /per ?(ml|g|gram)|value/.test(t)) {
    const unit = (Number(p.price) / pageSize.num).toFixed(2);
    b.say(`That works out to about ${CURRENCY_SYMBOL}${unit} per ${pageSize.unit}.`, ev("price", p.price), ev("size", p.size));
  }
  if (/do you (have|do|sell|make|offer) (it |this |one )?in|come in (other|different)|other sizes|bigger size/.test(t) && !b.gaps.some((g) => g.includes("size"))) {
    b.gap("whether it comes in other sizes");
  }

  // ---------- babies ----------
  if (/\bbab(y|ies)\b|infant|newborn|months? old|toddler/.test(t)) {
    b.flags.add("health");
    const ageLine = sentenceWith(`${p.usage_instructions} ${p.description}`, /month|newborn|children|little ones|infant|under \d+/i);
    if (ageLine) {
      b.say(`On use for little ones, the page says: "${ageLine}"`, ev(p.usage_instructions.includes(ageLine) ? "usage_instructions" : "description", ageLine));
    } else {
      b.gap("use on babies");
    }
  }

  // ---------- usage ----------
  const frequencyAsk = /how often|once a day|twice (a|per) day|twice daily|every other|more than (that|once)|once or twice|or twice/;
  const usageAsked =
    !orderIssue &&
    !durationAsked &&
    (frequencyAsk.test(t) ||
      /how (many|do i use|should i use|to use|long should|long do i|long to leave)|patch test|rinse|wash (it )?off|leave (it )?on|before or after|pumps?\b|(use|put|apply)[^.?!]{0,25}(lips|under (my )?eyes)|under makeup|massage (it )?in|in the morning|at night|morning or night|(right|correct) order|get the order|ok to use|okay to use/.test(
        t,
      ));
  if (usageAsked) {
    const u = p.usage_instructions;
    if (!u) {
      b.gap("how to use it");
    } else {
      b.say(`Here's how the page says to use it: "${u}"`, ev("usage_instructions", u));
      const look = `${u} ${p.description} ${p.allergen_statement}`.toLowerCase();
      const checks: [RegExp, RegExp, string][] = [
        [frequencyAsk, /morning|night|daily|twice|as (often|needed)|each|every|whenever|reapply|after (bathing|a bath|a shower)|bed/, "how often to use it"],
        [/patch test/, /patch test/, "patch testing"],
        [/rinse|wash (it )?off|leave (it )?on/, /rinse|wash|leave|overnight/, "whether to rinse it off"],
        [/before or after|(right|correct) order|get the order/, /before|after|then|last step|follow/, "where it goes in your routine"],
        [/pumps?\b/, /pump/, "how many pumps to use"],
        [/lips|under (my )?eyes|eye area/, /lip|eye/, "using it on lips or around the eyes"],
        [/how long (should|do) i leave|leave (it )?(on )?for/, /minute|overnight|morning/, "how long to leave it on"],
        [/under makeup/, /makeup/, "wearing it under makeup"],
      ];
      for (const [askRe, pageRe, topic] of checks) {
        if (askRe.test(t) && !pageRe.test(look)) b.gap(topic);
      }
      if (/patch test/.test(t)) {
        const pt = sentenceWith(`${p.allergen_statement} ${u}`, /patch test/i);
        if (pt && !u.includes(pt)) b.say(`The page also says: "${pt}"`, ev("allergen_statement", pt));
      }
    }
  }

  // ---------- nothing recognised ----------
  if (!b.body.length && !b.gaps.length) b.gap("that");

  const coverage = b.body.length === 0 ? "none" : b.gaps.length ? "partial" : "full";
  const reply = composeReply({
    firstName: q.shopper_first_name,
    opener: b.opener,
    mismatch: mm.mismatch && mm.mentioned ? mismatchNotice(mm.mentioned, title) : undefined,
    body: b.body,
    gaps: b.gaps,
  });

  return {
    hardGaps,
    draft: {
      questionId: q.question_id,
      productId: p.product_id,
      reply,
      coverage,
      gaps: b.gaps,
      flags: [...b.flags],
      mentionedProduct: mm.mismatch ? mm.mentioned : undefined,
      evidence: b.evidence,
      engine: "rules",
    },
  };
}
