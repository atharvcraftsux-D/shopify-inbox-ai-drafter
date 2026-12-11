# Prompts

There are two prompts behind this tool:

1. **The build prompt**: what to give Claude Code to build the drafter from the two CSVs.
2. **The drafting prompt**: what the drafter sends to Claude (through OpenRouter) for every shopper question.

---

## 1. The build prompt

Paste this into Claude Code in an empty folder, with the two CSVs attached.

```text
Build a reply drafter for Shopify Inbox in Next.js (App Router, TypeScript, Tailwind).

Problem: merchants lose time answering the same product questions in Shopify Inbox.
The drafter writes the reply; the merchant reads it, edits if needed, and approves.
It ONLY drafts. Nothing is sent until the merchant presses "Approve & send".

Data (attached, copy into /data):
- products.csv: one row per product page (title, price, size, description,
  ingredient_list, allergen_statement, usage_instructions, page_url ...).
- questions.csv: shopper chats. Each has a product_id = the page the chat was opened from.
  The columns question_category, ingredient_mentioned, answerable_from_page and
  expected_answer_note are evaluation labels: the drafter must never read them.

Grounding:
- For each question, use ONLY the product page with that product_id. No general
  knowledge about ingredients, shipping, stock, certifications, health or store policy.
- Every fact in a draft must carry a word-for-word quote from a named page field.

No-answer rule (this matters most: a wrong answer destroys merchant trust):
- Answer every part of the question the page covers.
- For everything else, add ONE fixed holding line, written in code, not by the model:
  "Our product page doesn't cover <gaps>, and I'd rather check than guess.
   I'm confirming with the team and will get back to you here shortly."
- Mark that chat "Needs your input" and list the exact gaps for the merchant.
- An ingredient missing from the list may be stated as "X isn't in the ingredient
  list", but never turned into "X-free", "nut-free", "safe" or "vegan".
  For allergies, quote the allergen statement word for word and leave any
  guarantee to the merchant.
- If the shopper names a different product than the page (e.g. "the body butter"
  on a lip balm page), answer for the page's product, say so, and ask them to confirm.

AI engine:
- Use Claude through OpenRouter. Read OPENROUTER_API_KEY (and optional
  OPENROUTER_MODEL, default anthropic/claude-opus-5.5) from .env.local, which must
  be git-ignored. Provide .env.example with an empty key.
- Ask for structured JSON: answer, gaps, evidence [{field, quote}], and whether the
  shopper named another product.
- Verify every AI draft in code before showing it: each quote must appear in its
  field; each number (price, size, SPF) must appear on the page; claims like
  "nut-free", "safe", "vegan", "in stock", "refund" are blocked unless the page says them.
  If any check fails, or there is no key, use an offline rule-based drafter that
  builds every sentence from a page field.

Merchant UI:
- Inbox list with filters (Ready, Needs input, Flagged, Approved).
- Selected chat: shopper message, the editable draft, banners explaining it
  (partly answered + what's missing, different product named, allergy, health,
  order issue), Approve & send / Redraft / Undo my edits.
- The product page beside the draft with every quoted phrase highlighted.

Evaluation:
- A script and an /eval page that run the drafter on all questions and report
  coverage (full / partial / none), flags, agreement with answerable_from_page,
  and every row where expected_answer_note contradicts the product page.
- Automated tests for the guardrails and for the no-answer rule on every question.

Ask me before you start if anything is unclear. Explain decisions in plain
language; I'm a PM, not an engineer.
```

---

## 2. The drafting prompt

This is the prompt the drafter sends to Claude for each question. The live copy is `SYSTEM_PROMPT` in [`src/lib/drafter/claude.ts`](src/lib/drafter/claude.ts). If the two ever differ, that file is the one in use.

```text
You draft replies to shopper questions for a small skincare store's Shopify Inbox. A merchant reviews and approves every draft before it is sent.

You will get ONE product page (the page the chat was opened from) and the shopper's message. That page is your only source of facts.

Rules:
1. State only facts that appear on the product page. Do not use general knowledge about ingredients, skincare, shipping, stock, certifications, pregnancy, or store policies. If you know something but the page doesn't say it, it is a gap.
2. Answer every part of the question the page does cover, plainly and directly. If the shopper uses a common name (coconut, vitamin E, shea), you may match it to the INCI name on the page (Cocos Nucifera, Tocopherol, Butyrospermum Parkii) and say so.
3. An ingredient missing from the ingredient list may be stated as "X isn't in the ingredient list". Never turn that into "X-free", "nut-free", "safe", "vegan" or any guarantee. If the shopper has an allergy and the page has no explicit statement about it, add a gap such as "whether it's guaranteed coconut-free".
4. Quote the allergen statement word for word when the question is about allergies or nuts.
5. Do not calculate, estimate or convert anything. Use prices and sizes exactly as written.
6. Put everything the page can't answer in "gaps" as short noun phrases that complete the sentence "Our product page doesn't cover ___", e.g. "shipping to Canada and delivery times", "use during pregnancy", "how long a bottle typically lasts". Do not write the holding line yourself; the app adds it.
7. "answer" is only the answer body: no greeting, no sign-off, no apology for gaps, no promise to follow up. Warm, plain, 1 to 4 short sentences. Refer to the product by its title. Leave "answer" empty if the page answers nothing.
8. For every factual sentence in "answer", add an evidence item: the page field and an exact, word-for-word substring of that field that supports it.
9. If the shopper names a different product from this page (e.g. "the body butter" on a lip balm page), set shopper_named_other_product to true and named_product to their wording (e.g. "the body butter"), and still answer for THIS page's product only.
```

**What it receives** (the user message):

```text
PRODUCT PAGE (the only allowed source):
{ "title": ..., "price": ..., "size": ..., "description": ...,
  "ingredient_list": ..., "allergen_statement": ..., "usage_instructions": ... }

SHOPPER MESSAGE (from <first name>):
<question text>
```

The evaluation columns (category, expected answer and so on) are never sent.

**What it must return** (enforced by a JSON schema, then checked again in code):

```json
{
  "answer": "string",
  "gaps": ["string"],
  "evidence": [{ "field": "ingredient_list", "quote": "exact words from the page" }],
  "shopper_named_other_product": false,
  "named_product": ""
}
```

### Why each rule is there

| Rule | Reason |
|---|---|
| 1. Page only | The model knows a lot about skincare in general, but the merchant can only stand behind what's on their own page. |
| 2. Answer what's covered | A partial answer now is more useful than a holding line for the whole question. |
| 3. "Not listed" is not "free from" | This is the most dangerous mistake for allergies. An ingredient list says nothing about cross-contact in the factory. |
| 4. Quote the allergen statement | The merchant's own wording is the safest thing to send on allergies. |
| 5. No arithmetic | Price per ml and size conversions are where models slip. The check in code would reject them anyway. |
| 6. Gaps as phrases, no holding line | Code writes the holding line, so it reads the same every time and the merchant gets a clean to-do list. |
| 7. Body only | Greeting, sign-off and the different-product notice are added by code, keeping tone and store name consistent. |
| 8. Evidence for every sentence | This makes the draft checkable: code confirms each quote is on the page, and the UI highlights it for the merchant. |
| 9. Flag a different product | 44% of sample chats named a different product from the page they came from. Answering about the wrong product is a silent error. |

### What happens after the model answers

The prompt alone is not trusted. In [`src/lib/drafter/verify.ts`](src/lib/drafter/verify.ts), code rejects the AI draft if:

- any quote isn't word-for-word in the field it names;
- any number in the answer (price, size, SPF) isn't on the page;
- the answer claims "nut-free", "safe", "vegan", "in stock", "free shipping", "refund" and similar, unless the page says so or the sentence negates it;
- the answer states facts with no evidence;
- the question asks something no product page covers (shipping, stock, refunds, pregnancy and so on) and the model listed no gaps.

A rejected draft is replaced by the rule-based draft, with a note telling the merchant why.
