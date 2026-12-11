// Guardrail and policy tests. Usage: npm test
import assert from "node:assert/strict";
import { getProduct, getQuestions } from "../src/lib/data";
import { draftWithRules } from "../src/lib/drafter/rules";
import { checkAssurances, checkEvidence, checkNumbers } from "../src/lib/drafter/verify";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`  FAIL ${name}\n       ${(e as Error).message}`);
    process.exitCode = 1;
  }
}

const balm = getProduct("DSP-003")!; // Baby Bottom Balm: no almond, no nut statement
const butter = getProduct("DSP-022")!; // Whipped Shea Body Butter: coconut + shea

console.log("Guardrails on AI drafts");
test("rejects a quote that isn't on the page", () => {
  assert.ok(checkEvidence([{ field: "ingredient_list", quote: "Prunus Amygdalus Dulcis Oil" }], balm));
});
test("accepts a real quote (case and spacing ignored)", () => {
  assert.equal(checkEvidence([{ field: "ingredient_list", quote: "zinc  oxide" }], balm), null);
});
test("rejects a quote attributed to the wrong field", () => {
  assert.ok(checkEvidence([{ field: "allergen_statement", quote: "Zinc Oxide" }], balm));
});
test("rejects a price that isn't on the page", () => {
  assert.ok(checkNumbers("It's $12.50 for 75 g.", balm));
});
test("accepts the page's own price and size", () => {
  assert.equal(checkNumbers("It's $14.00 for 75 g.", balm), null);
});
test('rejects "it\'s nut-free" when the page never says so', () => {
  assert.ok(checkAssurances("Good news, it's nut-free!", balm));
});
test('allows "we can\'t call it nut-free"', () => {
  assert.equal(checkAssurances("So we can't call it nut-free.", balm), null);
});
test('rejects "safe for your baby"', () => {
  assert.ok(checkAssurances("It's safe for your baby.", butter));
});

console.log("No-answer rule on every question");
for (const q of getQuestions()) {
  const p = getProduct(q.product_id)!;
  const { draft } = draftWithRules(q, p);
  test(`${q.question_id}: every quote is on the page, no unbacked assurance`, () => {
    assert.equal(checkEvidence(draft.evidence, p), null);
    // The answer paragraphs only: the fixed holding line names topics ("refund") without claiming anything.
    const body = draft.reply
      .split("\n\n")
      .slice(1, -1)
      .filter((para) => !para.includes("I'd rather check than guess"))
      .join(" ");
    assert.equal(checkAssurances(body, p), null);
  });
  test(`${q.question_id}: a gap always produces the holding line, and only then`, () => {
    const hasHolding = draft.reply.includes("I'd rather check than guess");
    assert.equal(hasHolding, draft.gaps.length > 0);
  });
}

console.log("Specific policy cases");
const byId = (id: string) => {
  const q = getQuestions().find((x) => x.question_id === id)!;
  return draftWithRules(q, getProduct(q.product_id)!).draft;
};
test("Q-001 almond on Baby Bottom Balm: says not listed, never 'nut-free', merchant confirms facility", () => {
  const d = byId("Q-001");
  assert.match(d.reply, /Almond isn't in the Baby Bottom Balm's ingredient list/);
  assert.doesNotMatch(d.reply, /\bis nut-free|it's nut-free/);
  assert.ok(d.gaps.some((g) => /facility/.test(g)));
});
test("Q-002 'body butter' asked from Rose Lip Balm page is flagged as a product mismatch", () => {
  assert.ok(byId("Q-002").flags.includes("product_mismatch"));
});
test("Q-006 'Contains coconut oil' is not treated as a nut warning", () => {
  assert.doesNotMatch(byId("Q-006").reply, /can't describe it as nut-free/);
});
test("Q-013 shipping to Canada: holding line only", () => {
  const d = byId("Q-013");
  assert.equal(d.coverage, "none");
  assert.ok(d.gaps[0].includes("Canada"));
});
test("Q-078 'cracked heels' is not a damaged order", () => {
  assert.ok(!byId("Q-078").flags.includes("order_issue"));
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
