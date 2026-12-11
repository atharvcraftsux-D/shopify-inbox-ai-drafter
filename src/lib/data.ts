import fs from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv";

/** One product page from the store catalog snapshot. */
export interface Product {
  product_id: string;
  product_handle: string;
  title: string;
  product_type: string;
  vendor: string;
  price: string;
  size: string;
  description: string;
  ingredient_list: string;
  allergen_statement: string;
  usage_instructions: string;
  page_url: string;
  last_updated: string;
}

/**
 * One shopper chat from Shopify Inbox.
 * Only question_id, product_id, chat_received_at, shopper_first_name and
 * question_text exist in a live inbox. The other columns are evaluation labels
 * and the drafter never reads them.
 */
export interface Question {
  question_id: string;
  product_id: string;
  chat_received_at: string;
  shopper_first_name: string;
  question_text: string;
  // evaluation-only labels (never shown to the drafter)
  question_category: string;
  ingredient_mentioned: string;
  answerable_from_page: string;
  expected_answer_note: string;
}

export { PAGE_FIELDS, FIELD_LABELS, type PageField } from "./fields";

const DATA_DIR = path.join(process.cwd(), "data");

let cache: { products: Product[]; questions: Question[] } | null = null;

function load() {
  if (!cache) {
    const products = parseCsv(fs.readFileSync(path.join(DATA_DIR, "products.csv"), "utf8")) as unknown as Product[];
    const questions = parseCsv(fs.readFileSync(path.join(DATA_DIR, "questions.csv"), "utf8")) as unknown as Question[];
    cache = { products, questions };
  }
  return cache;
}

export function getProducts(): Product[] {
  return load().products;
}

export function getQuestions(): Question[] {
  return load().questions;
}

export function getProduct(id: string): Product | undefined {
  return load().products.find((p) => p.product_id === id);
}

export function getQuestion(id: string): Question | undefined {
  return load().questions.find((q) => q.question_id === id);
}

/** Split an INCI ingredient list into entries, keeping parentheses intact. */
export function splitIngredients(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
