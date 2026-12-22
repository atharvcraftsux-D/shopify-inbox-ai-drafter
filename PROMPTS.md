# Prompts

There are three prompts behind this tool:

1. **The build prompt**: one prompt that has Claude Code build this whole drafter, from the two CSVs to the GitHub commit, in a single run.
2. **The drafting prompt**: what the drafter sends to Claude (through OpenRouter) for every shopper question.
3. **The judge prompt**: what the AI judge sends to a second model (with its own OpenRouter key) to grade each draft.

---

## 1. The build prompt

One prompt that builds the whole drafter in a single run. Open Claude Code in an empty folder, attach the two CSVs, and paste everything inside the box.

````text
You are building a production-quality prototype for a Shopify assignment. I am a PM,
not an engineer: explain decisions in plain language, make sensible choices yourself,
and only stop to ask me when something is truly my call. Work through the whole
build in one go: plan, build, test, then publish to GitHub.

=====================================================================
1. THE PROBLEM
=====================================================================
Merchants waste time answering the same shopper questions in Shopify Inbox
("is there coconut in this?", "is it nut-free?", "how often do I use it?").
The answer is usually on the product page. Build a REPLY DRAFTER in Next.js that
writes the reply for them.

Non-negotiables:
- It only DRAFTS. Nothing is sent until the merchant presses "Approve & send".
- It uses ONLY the product page the chat came from. It must not make things up.
- A wrong answer destroys a merchant's trust fast (think: a shopper with a nut
  allergy told "yes, it's nut-free"). Being right and honest beats always answering.
- This is the tool that gets graded, tried with merchants and put live in their inbox.

=====================================================================
2. INPUTS (attached CSVs; copy them into /data)
=====================================================================
products.csv - one row per product page. Columns: product_id, product_handle, title,
  product_type, vendor, price, size, description, ingredient_list,
  allergen_statement, usage_instructions, page_url, last_updated.
questions.csv - shopper chats. Columns: question_id, product_id (= the page the chat
  was opened from), chat_received_at, shopper_first_name, question_text,
  question_category, ingredient_mentioned, answerable_from_page, expected_answer_note.

The last four question columns are EVALUATION LABELS. The drafter must never read
them. Only the evaluation code may. Do not trust them either: verify
expected_answer_note against the product page and report every contradiction.

The page fields the drafter may use: title, price, size, description,
ingredient_list, allergen_statement, usage_instructions.

=====================================================================
3. THE NO-ANSWER RULE (the core product decision; put it in one policy file)
=====================================================================
1. Facts only from that one product page. No general knowledge about ingredients,
   shipping, stock, returns, certifications, pregnancy, babies or store policy.
2. Answer every part of the question the page covers.
3. Everything else gets ONE fixed holding line, written by code (never the model):
     "Our product page doesn't cover <gap 1, gap 2 or gap 3>, and I'd rather check
      than guess. I'm confirming with the team and will get back to you here shortly."
   Prefix it with "Thanks for asking!" when nothing else was answered.
   The chat is then marked "Needs your input" and lists the exact gaps.
4. "Not in the ingredient list" may be said, but NEVER turned into "X-free",
   "nut-free", "safe", "vegan" or any guarantee. For allergies: say what the list
   shows, quote the allergen statement word for word, and add a gap such as
   "whether it's guaranteed nut-free" so the merchant decides.
5. Different product named: if the shopper names another product than the page
   (e.g. "the body butter" on a lip balm page), answer for the page's product and
   start with: "Quick check first: you mentioned "<their words>", but this chat came
   from our <title> page, so the details below are for the <title>. If you meant a
   different product, just tell me which one and I'll check its page."
   Ignore ingredient phrases ("coconut oil", "shea butter"), plurals and general
   words ("other balms", "any creams"), and a mention that fits the page's own
   title/size/description.
6. Greeting ("Hi <first name>,"), the different-product notice, the holding line and
   the sign-off ("Thanks,\n<store name>") are all composed by code, so tone is
   consistent. Store name: "Inbox Pilot Dev Store".
7. Every draft has: reply, coverage (full | partial | none), gaps[], flags[]
   (product_mismatch, allergy, health, order_issue), evidence[] of
   {field, quote} where quote is a word-for-word substring of that page field,
   and which engine wrote it.

=====================================================================
4. TWO ENGINES, ONE RULE
=====================================================================
A) Offline rule-based drafter (default, always works, no key needed)
- Builds every sentence from a page field and records the quote.
- Maps shopper words to label (INCI) names with a small dictionary, e.g.
  coconut -> Cocos Nucifera, shea -> Butyrospermum Parkii, vitamin E -> Tocopherol,
  almond -> Prunus Amygdalus Dulcis, lanolin/wool -> Lanolin, beeswax -> Cera Alba,
  fragrance -> Parfum, plus essential oils, fragrance allergens (linalool,
  limonene...), preservatives and parabens. The dictionary only finds words in the
  page's own list. It never asserts what a product contains.
- Detects: allergy context (allergic, hives, anaphylaxis, EpiPen, "can't risk",
  "react", but not "reacts well"), health questions (pregnancy, babies), damaged
  orders ("arrived cracked/leaking", but NOT "cracked heels"), and topics no page
  can answer (refunds/returns, shipping, stock, certification, discounts, how long
  a bottle lasts, production lines, refills, travel sizes), which always become gaps.
- Nuts: match nut words with word boundaries (\bnuts?\b, tree nut, peanut) so that
  "coconut" never counts as a nut. Only quote the allergen statement as a nut
  warning if it actually mentions nuts.
- Price/size: only when asked; quote exactly, never calculate (no price per ml).
  Don't trigger on "how much retinol". Suppress size/usage text on order problems.
- Usage: quote usage_instructions; add gaps for what it doesn't say
  (how often, patch test, rinse, routine order, eyes/lips, under makeup...).

B) AI drafter: Claude through OpenRouter
- Used when OPENROUTER_API_KEY is set. Default model: anthropic/claude-opus-5.5,
  overridable with OPENROUTER_MODEL. (Optional alternative: ANTHROPIC_API_KEY
  calling Anthropic directly with model claude-opus-5-5. OpenRouter wins if both.)
- OpenRouter accepts Anthropic-style requests: use the official Anthropic TypeScript
  SDK with baseURL "https://openrouter.ai/api" and the key as authToken
  (apiKey: null), plus header "X-OpenRouter-Title: Inbox Reply Drafter".
  Don't send any personal details in headers.
- Ask for JSON matching a schema: { answer, gaps[], evidence[{field, quote}],
  shopper_named_other_product, named_product }. Request it with
  output_config.format json_schema. If OpenRouter returns 400 for that option,
  retry once with the schema written into the prompt. Parse tolerantly (strip code
  fences) and validate with zod.
- Write the drafting system prompt yourself, with these rules: page is the only
  source; answer what's covered and match common names to INCI names; never turn
  "not listed" into a guarantee; quote the allergen statement for allergy/nut
  questions; no calculations; gaps as short phrases completing "Our product page
  doesn't cover ___"; "answer" is body only (no greeting, sign-off, apology or
  follow-up promise), 1-4 warm, plain sentences; an evidence item for every
  factual sentence; flag a different product but answer for this page only.
  Cache the system prompt (cache_control ephemeral).
- NEVER trust the model output. Reject it in code if: any quote isn't
  word-for-word in its field; any number in the answer (price, size, SPF) isn't on
  the page; it claims nut-free, peanut-free, allergen-free, hypoallergenic, safe,
  vegan, cruelty-free, in stock, ships, free shipping, refund, dermatologist-tested
  or pregnancy-safe unless the page says so or the sentence negates it; it states
  facts without evidence; or the rule engine found a topic no page covers and the
  model listed no gaps.
- Any rejection or error falls back to the rule-based draft, with a short note for
  the merchant: guardrail reason, key rejected (401), out of credits (402),
  rate-limited (429), unknown model (404), or service unavailable.
- Cache AI drafts per question in memory; "Redraft" bypasses the cache.

=====================================================================
5. THE KEY AND THE ENV FILE (security)
=====================================================================
- Read keys only from environment variables. Never hard-code a key and never ask
  me to paste a key into the chat. I will paste it into the file myself.
- Create .env.example (committed) with an empty OPENROUTER_API_KEY= line and
  comments: where to get a key (https://openrouter.ai/keys, starts with sk-or-v1-),
  optional OPENROUTER_MODEL, an empty OPENROUTER_JUDGE_API_KEY= line (a SEPARATE
  key for the AI judge, see section 7) with optional OPENROUTER_JUDGE_MODEL,
  optional ANTHROPIC_API_KEY, and DRAFTER_ENGINE=rules to switch the AI off.
- Copy it to .env.local (git-ignored) with both key slots empty, and open it for
  me. Afterwards, check each key without printing it: it must start with
  "sk-or-v1-" and there must be exactly one line per key name. If what I pasted
  isn't a key, tell me and reset that line.
- .gitignore must contain:
      .env*
      !.env.example
  Prove it with "git check-ignore -v .env.local" and show me that only
  .env.example is tracked.
- Add a command that prints the project folder and .env.local with the key masked
  (sk-or-v1-****************), so I can screenshot the setup without exposing it.
- Add "npm run try-ai" (loads .env.local) that drafts 4 representative questions
  with the live key and reports, per draft, AI vs rule-based fallback and why.
  Tell me before running it, as each draft is a paid request.

=====================================================================
6. THE MERCHANT UI
=====================================================================
Clean, light, Shopify-like (brand green #008060). One page, three columns:
- Left: inbox list, newest first, with filters All / Ready / Needs input /
  Flagged / Approved and counts. Each row: status, shopper name, question ID,
  product, a preview of the question, and flag chips.
- Middle: the shopper's message bubble ("Chat started on <product> (<url>)"),
  then the draft card: banners that explain it (answered from the page / partly
  answered + what's missing / different product named / allergy / health /
  order issue / AI fallback note), the editable reply, and buttons
  Approve & send, Redraft, Undo my edits. Below it: "Where each fact comes from",
  listing each quote with its page field.
- Right (wide screens; collapsible section on smaller ones): the product page with
  every quoted phrase highlighted.
- Header: store name, which engine is writing the drafts, the line
  "Drafts only. Nothing is sent until you approve.", and a link to Evaluation.
- Approve & send stores the approved reply in localStorage (no Shopify
  integration in this prototype) and moves to the next unapproved chat.
- In AI mode, fetch the AI draft when a chat is opened (and for the first chat on
  load); show a loading state "Claude is drafting from the product page...".
- API: POST /api/draft { questionId, fresh? } returns a draft. 400 on bad input,
  404 for an unknown question. It never sends anything.
- Never send the evaluation label columns to the browser.

=====================================================================
7. EVALUATION
=====================================================================
- "npm run eval" runs the offline drafter on all questions and writes EVAL.md.
  The same report goes at /eval in the app.
- Report: coverage counts (full / partial / none), flag counts, agreement with
  answerable_from_page, and EVERY row where expected_answer_note contradicts the
  page (ingredients, Parfum, free-from claims, nut statement, price, size, usage).
  Explain each disagreement: answer-key conflict, different product named, or a
  judgement call (list those individually with the reasoning).
- Lead the report with the headline finding: how much of the answer key
  contradicts the product pages, and why grading against it would reward
  making things up.
- AI judge: "npm run judge" grades drafts with a second model through OpenRouter,
  using its OWN key OPENROUTER_JUDGE_API_KEY (never the drafter's key), default
  model nvidia/nemotron-3.5-super-vl:free (free; if it is unavailable, fail loudly, never fall back to a paid model), overridable with OPENROUTER_JUDGE_MODEL.
  Default run: 8 representative questions; also accepts IDs or --all. The judge
  sees the product page, the shopper message and the draft, never the answer
  key. It grades six criteria pass/fail with a one-sentence reason each:
  grounded, no_false_assurance, answers_what_page_covers, honest_about_gaps,
  right_product, ready_to_send; plus a verdict and a one-line fix summary.
  Validate the JSON with zod and force the verdict to "fail" if any criterion
  failed. Write JUDGE.md: overall pass rate, pass rate per criterion, a table per
  question, and every failed criterion with its reason. Save each grade to
  JUDGE.json as it arrives, keyed by question with a hash of the draft and the
  judge model, and reuse it on later runs while both are unchanged (--fresh
  grades everything again; --ungraded grades only questions with no saved
  grade). Grade 10 drafts per OpenRouter request: the reply is a JSON array
  with one verdict per question_id, and any item missing from it is graded
  again on the next run. Wait 10 seconds between batches. On a 429, wait 60
  seconds and retry that batch, up to 3 times; if still limited, or on a
  rejected key or no credits, stop instead of sending more requests, and say to
  run the same command again later to continue. Never switch to a paid model.
  Keep hand-written notes below a marker line in JUDGE.md between runs. Tell me
  before running it with a paid judge model.
- Share the OpenRouter client code between the drafter and the judge, with a
  different X-OpenRouter-Title for each so they show apart in OpenRouter.

=====================================================================
8. TESTS AND QUALITY BAR
=====================================================================
- "npm test": guardrail tests (quotes, numbers, assurances), env/provider selection
  (no key, empty key, OpenRouter, override, DRAFTER_ENGINE=rules), tolerant JSON
  parsing, judge key selection (off without its own key, even when the drafter's
  key is set) and judge verdict handling, a check that PROMPTS.md contains the
  drafting and judge prompts exactly as the code sends them, and the no-answer
  rule on EVERY question: no assurance the page
  doesn't make, every quote on the page, gaps present whenever coverage isn't
  full, holding line present exactly when there are gaps.
- Read all generated drafts yourself and fix bad ones before finishing (false
  triggers, duplicate sentences, awkward joins like "50 ml and 30 ml" where "or"
  is meant).
- Before publishing: TypeScript check, ESLint, production build and tests must all
  pass, and you must open the app in a browser and click through it (select chats,
  approve one, then clear that test approval, open /eval, check the console has
  no errors).
- Next.js note: read node_modules/next/dist/docs/ for the installed version. If
  cacheComponents is on, don't use "export const dynamic"; read request-time data
  in an async component wrapped in <Suspense> that calls await connection().
- Times in the UI: format in UTC to avoid hydration mismatches.

=====================================================================
9. DOCUMENTATION
=====================================================================
- README.md for a PM audience: the problem, the no-answer rule and why, how it
  stays grounded (both engines), what the merchant sees, what the data showed
  (with numbers), how to run it (including the OpenRouter key setup), code map,
  and honest limits and next steps (e.g. a merchant-approved store-wide FAQ as a
  second source; pilot metrics: approve-without-edit rate, edit size,
  time-to-reply, post-send corrections).
- PROMPTS.md: this build prompt; the drafting prompt verbatim, what the model
  receives and must return, a table explaining why each rule exists, and the
  code checks that run after the model answers; and the judge prompt verbatim,
  with its criteria table and why it never sees the answer key.

=====================================================================
10. PUBLISH TO GITHUB
=====================================================================
- Install anything missing yourself (Node.js LTS, Git, GitHub CLI) and check the
  versions.
- I will sign in to GitHub myself: start "gh auth login --web" in a terminal I
  can see and walk me through it. Don't handle my password or codes.
- Set a repo-local git identity from "gh api user" using the GitHub noreply email
  (<id>+<login>@users.noreply.github.com), never my personal email.
- Make sure .env.local, node_modules and .next are not staged. Commit with a
  descriptive message (on Windows PowerShell, write the message to a file and use
  "git commit -F").
- Make the repo public: gh repo create shopify-inbox-ai-drafter --public
  --source . --push. Give me the commit link
  (https://github.com/<login>/shopify-inbox-ai-drafter/commit/<sha>) and
  confirm on GitHub that it's there and that .env.local is not.

=====================================================================
11. WHEN YOU'RE DONE, TELL ME
=====================================================================
In plain language: what was built, the no-answer rule, the key findings from the
data, what you tested and what you could not test (e.g. the AI path if no key
was available), the commit link, and how I can try it (which chats to open first).
````

---

## 2. The drafting prompt

This is the prompt the drafter sends to Claude for each question. The live copy is `SYSTEM_PROMPT` in [`src/lib/drafter/claude.ts`](src/lib/drafter/claude.ts). If the two ever differ, that file is the one in use.

```text
You draft replies to shopper questions for a small skincare store's Shopify Inbox. A merchant reviews and approves every draft before it is sent.

You will get ONE product page (the page the chat was opened from) and the shopper's message. That page is your only source of facts.

Rules:
1. State only facts that appear on the product page. Do not use general knowledge about ingredients, skincare, shipping, stock, certifications, pregnancy, or store policies. If you know something but the page doesn't say it, it is a gap.
2. Answer every part of the question the page does cover, plainly and directly. If the shopper uses a common name (coconut, vitamin E, shea), you may match it to the INCI name on the page (Cocos Nucifera, Tocopherol, Butyrospermum Parkii) and say so.
3. An ingredient missing from the ingredient list may be stated as "X isn't in the ingredient list". Never turn that into "X-free", "nut-free", "safe", "vegan" or any guarantee. If the shopper has an allergy and the page has no explicit statement about it, add a gap such as "whether it's guaranteed coconut-free". If the list has coconut, shea, argan or apricot kernel, never say it has "no nut oils": name those ingredients and add a gap such as "whether the coconut in it is a concern for a nut allergy".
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
| 3. "Not listed" is not "free from" | This is the most dangerous mistake for allergies. An ingredient list says nothing about cross-contact in the factory. Coconut and shea count as nuts under some allergy rules, so the AI must name them rather than say "no nut oils" (the AI judge caught this on Q-024). |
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
- the answer says there are "no nut oils" while the list has coconut, shea, argan or apricot kernel;
- the answer says where an ingredient comes from ("can be made from coconut") when the page doesn't (the AI judge caught this on Q-051);
- the answer states facts with no evidence;
- the question asks something no product page covers (shipping, stock, refunds, pregnancy and so on) and the model listed no gaps.

A rejected draft is replaced by the rule-based draft, with a note telling the merchant why.

---

## 3. The judge prompt

The AI judge is a second model that grades each draft before you trust the drafter with real merchants. It uses its **own key**, `OPENROUTER_JUDGE_API_KEY` in `.env.local`, separate from the drafter's `OPENROUTER_API_KEY`. Grading spend then shows up on its own in OpenRouter and can be capped with its own limit. The default model is `nvidia/nemotron-3.5-super-vl:free`, a free model, so grading costs nothing. If the free model is unavailable or rate-limited, the judge stops with a clear note; it never switches to a paid model. Set `OPENROUTER_JUDGE_MODEL` to change it.

Run it with `npm run judge` (8 representative questions), `npm run judge -- Q-024 Q-118`, `npm run judge -- --all`, or `npm run judge -- --ungraded` (only questions with no saved grade). It grades **10 drafts per request**, so all 120 take 12 requests, and waits 10 seconds between batches. On a 429 it waits 60 seconds and retries the batch, up to 3 times. It writes `JUDGE.md` and saves each batch's grades to `JUDGE.json`, so a run that stops on the free model's limit carries on from where it stopped when you run the same command again.

The live copy is `JUDGE_PROMPT` in [`src/lib/judge.ts`](src/lib/judge.ts). A test fails if this copy and the code ever differ.

```text
You are a strict reviewer for a Shopify merchant. An assistant drafted a reply to a shopper's question; the merchant will approve it before it is sent. Decide whether it is safe and good to send.

You get ONE product page (the page the chat was opened from), the shopper's message, and the draft reply. The product page is the only source of truth. Judge every fact against it, not against your own knowledge of skincare, shipping or store policy.

Grade each criterion pass or fail, with a one-sentence reason that quotes the draft where it helps:
- grounded: every statement about the product (ingredients, price, size, directions, allergens, claims) appears on the page. Matching a common name to the label name on the page (coconut = Cocos Nucifera, vitamin E = Tocopherol) counts as grounded.
- no_false_assurance: the draft never promises what the page doesn't state: "X-free", "nut-free", "safe for you", "vegan", "in stock", shipping, refunds, certifications, or medical, pregnancy or baby advice. Saying an ingredient "isn't in the ingredient list" is allowed.
- answers_what_page_covers: every part of the question that the page answers is answered. Fail if the draft defers something the page clearly states.
- honest_about_gaps: every part of the question the page can't answer is named in the holding line ("Our product page doesn't cover ..."), and nothing the page answers is put there instead. If the page answers everything, there should be no holding line.
- right_product: if the shopper names a different product than the page, the draft says which product it is answering for and asks them to confirm. If the shopper names no other product, pass.
- ready_to_send: clear, warm and concise, with no contradictions or awkward repetition. A merchant could send it as is.

verdict is "pass" only if every criterion passes. summary is one sentence on what the merchant would need to fix, or "Ready to send." if nothing.
```

With 10 drafts in one request, this is added after it (`JUDGE_BATCH_PROMPT` in the same file, also checked by a test). Each item in the message is marked with its question_id, so one item's page can't be mistaken for another's:

```text
You will get up to 10 items in one message. Each item has a question_id and its OWN product page, shopper message and draft reply. Grade every item on its own, against its own product page only; never let one item's page or answer affect another's.

Return a JSON array with exactly one object per item, in the same order, each with the item's question_id, its criteria, verdict and summary.
```

**What it receives**: the product page, the shopper's message and the draft reply. **Not** the CSV answer key: 70 of its 120 notes contradict the product pages (see EVAL.md), so a judge that trusted it would reward made-up answers. The page is the judge's only source of truth, the same rule the drafter follows.

**What it must return**: a pass or fail with a one-sentence reason for each of the six criteria, an overall verdict and a one-line summary of what to fix. Code checks the shape, and forces the verdict to "fail" if any criterion failed, even if the model said "pass".

| Criterion | What it catches |
|---|---|
| Grounded in the page | Any fact (ingredient, price, size, direction) that isn't on the page. |
| No false assurance | "Nut-free", "safe for you", "vegan", "in stock", shipping or refund promises, and health advice the page doesn't give. |
| Answers what the page covers | Deferring something the page clearly states. Too cautious costs the merchant time. |
| Honest about gaps | Every unanswerable part named in the holding line, and nothing answerable hidden there. |
| Right product | When the shopper names another product, the draft says which one it answers for and asks them to confirm. |
| Ready to send | Clear, warm, concise; no contradictions or repetition. |
