# Inbox Reply Drafter

A Next.js tool that drafts replies to shopper questions in Shopify Inbox. **It uses only the product page the chat came from, and nothing is sent until the merchant approves.**

## The problem

Small merchants answer the same product questions over and over: "is there coconut in this?", "is it nut-free?", "how often do I use it?". Each one means opening the product page, reading the label and typing a reply. The answer is usually already on the page. The drafter does that lookup and writing, so the merchant only reads, edits if needed, and approves.

A wrong answer costs more than a slow one. If a shopper with a nut allergy is told "yes, it's nut-free" and it isn't, the merchant loses that customer's trust and may face something much worse. So the design favours being right and honest over always having an answer.

## The no-answer rule

This is the core product decision. It lives in [`src/lib/drafter/policy.ts`](src/lib/drafter/policy.ts).

1. **Only facts from the product page.** The drafter reads one page: the one the chat was opened from. No general knowledge about the product, shipping, stock, certifications or health.
2. **Answer what the page covers.** If the shopper asks two things and the page answers one, the draft answers that one.
3. **One fixed holding line for everything else:**
   > Our product page doesn't cover *shipping to Canada and delivery times*, and I'd rather check than guess. I'm confirming with the team and will get back to you here shortly.

   The wording is fixed in code, not written by the model, so it reads the same every time. The card is marked **Needs your input** and lists exactly what the merchant has to follow up on.
4. **"Not in the ingredient list" never becomes "free from" or "safe".** For an allergy, the draft says the ingredient isn't listed, quotes the allergen statement word for word, and passes any guarantee (for example a nut-free facility) to the merchant.
5. **If the shopper names a different product** (for example "the body butter" on a lip balm page), the draft says which product it's answering for and asks them to confirm. 53 of the 120 sample chats did this.
6. **Draft only.** Every reply waits for the merchant to press **Approve & send**.

Why a holding line and not silence? The shopper gets a fast, honest reply. The merchant can send it straight away and follow up later, or add the missing answer before approving. Either way, nothing made up reaches the shopper.

## How it stays grounded

The drafter has two engines, and both obey the same rule.

| Engine | When | How it stays on the page |
|---|---|---|
| **Claude via OpenRouter** (`anthropic/claude-opus-5.5`) | `OPENROUTER_API_KEY` is set in `.env.local` (an `ANTHROPIC_API_KEY` also works) | Uses the drafting prompt in [PROMPTS.md](PROMPTS.md). Returns structured JSON: an answer, the gaps, and a word-for-word quote from a named page field for every fact. Code then checks every quote against the page, every number (price, size, SPF) against the page, and blocks unbacked claims like "nut-free", "safe" or "vegan". If any check fails, the AI draft is thrown away and the rule-based draft is shown, with a note saying why. |
| **Offline rules** | No key (default) | Every sentence is built from a page field and carries its quote. Shopper words are mapped to label names with a small dictionary ("coconut" → *Cocos Nucifera*, "vitamin E" → *Tocopherol*). The dictionary only helps find a word in the page's own list. It never says what a product contains. |

In both engines, the greeting, the different-product notice, the holding line and the sign-off are written by code.

## What the merchant sees

- **Inbox list** with filters: Ready, Needs input, Flagged, Approved.
- **The draft** in an editable box, with **Approve & send** and **Redraft** buttons.
- **Banners** that explain the draft: answered from the page, partly answered (and what's missing), different product named, allergy, health question, or order issue.
- **The product page beside the draft**, with every quoted phrase highlighted, so checking takes seconds.
- **Where each fact comes from**: each quote listed with its page field.

In this prototype, approving records the reply in the browser (localStorage). It does not post to Shopify.

## What the sample data showed

`npm run eval` runs the offline drafter on all 120 questions and writes [`EVAL.md`](EVAL.md). The same report is at `/eval` in the app.

| Result | Count |
|---|---|
| Fully answered from the page | 48 (40%) |
| Partly answered + holding line | 52 (43%) |
| Holding line only (shipping, stock, refunds, pregnancy…) | 20 (17%) |
| Shopper named a different product | 53 (44%) |
| **Answer-key notes that contradict the product page** | **70 (58%)** |

The most important finding is in the last row. The question file's `expected_answer_note` column often doesn't match the product pages. For example:

- **Q-001** says the Baby Bottom Balm contains almond oil. Its ingredient list has no almond.
- **Q-035** gives the Arnica Muscle Balm's price as 14.50 for 30 ml. The page says $22.00 for 60 g.
- **Q-006** says the body butter has a tree-nut facility warning. Its allergen statement only says "Contains coconut oil and shea butter."

A drafter graded against that key would score higher by making things up. So the drafter never reads the label columns, and the eval reports every place the key contradicts the page instead of treating the key as truth.

The drafter agrees with the CSV's `answerable_from_page` label on 73 of 120 questions. 42 of the 47 disagreements are rows where the note contradicts the page, or the shopper named a different product. The other 5 are judgement calls:

- **Stricter than the key (4):** three allergy cases where the drafter states what the label shows but leaves the guarantee to the merchant (Q-077 peanuts, Q-112 tree nuts, and Q-087, where shea butter is listed for a shopper with a tree-nut allergy), and one where it won't say no refill exists just because this page doesn't list one (Q-050).
- **Looser than the key (1):** "is it paraben-free?" (Q-045). The drafter answers from the full ingredient list, which has no parabens. The key wants an explicit "paraben-free" claim. A full ingredient list is the complete formula, and parabens have no cross-contact risk like allergens do, so the drafter treats the list as a real answer. (Q-119 used to be here too; it now also names the missing preservatives information as a gap, after the AI judge flagged it.)

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run dev          # http://localhost:3000
```

To have Claude write the drafts through OpenRouter:

1. Create a key at https://openrouter.ai/keys (it starts with `sk-or-v1-`) and add credits.
2. Copy `.env.example` to `.env.local` and paste the key after `OPENROUTER_API_KEY=`.
   `.env.local` is git-ignored, so the key never reaches GitHub.
3. Restart `npm run dev`. The top bar shows **Claude via OpenRouter**.

```bash
npm run try-ai       # drafts 4 sample questions with the AI to check the key (paid requests)
```

Without a key, the app runs the offline rule-based drafter.

### The AI judge (its own key)

`npm run judge` has a second model grade each draft against the product page, on six pass/fail criteria: grounded in the page, no false assurance, answers what the page covers, honest about gaps, right product, and ready to send. It writes `JUDGE.md` with the overall pass rate, the pass rate per criterion and the reason for every failure.

The judge uses its **own** OpenRouter key, so grading spend is tracked and capped apart from drafting:

1. Create a second key at https://openrouter.ai/keys (you can give it its own credit limit).
2. Paste it after `OPENROUTER_JUDGE_API_KEY=` in `.env.local`. Optional: `OPENROUTER_JUDGE_MODEL` (default `nvidia/nemotron-3.5-super-vl:free`, a free model: grading costs nothing, and if the free model is unavailable or rate-limited the judge stops with a clear note instead of switching to a paid model).

```bash
npm run judge                  # 8 representative questions
npm run judge -- Q-024 Q-118   # specific questions
npm run judge -- --all         # all 120
npm run judge -- --ungraded    # only questions with no saved grade yet
npm run judge -- --all --fresh # grade all 120 again, ignoring saved grades
```

The judge grades 10 drafts per OpenRouter request (one JSON array, one verdict per question_id), so all 120 take 12 requests instead of 120. That matters because the free model allows only a limited number of requests a day (OpenRouter sets the limit). It waits 10 seconds between batches. On a rate limit (429) it waits 60 seconds and retries that batch, up to 3 times; if it's still limited it stops, and running the same command again later carries on. Each batch's grades are saved to `JUDGE.json` as soon as they arrive. A saved grade is reused only while the draft and judge model are unchanged, so fixing a draft gets it graded again. Notes below the marker line at the end of `JUDGE.md` are kept when the report is rewritten.

The judge never sees the CSV answer key, because 70 of its 120 notes contradict the product pages. The judge prompt and the reason for each criterion are in [PROMPTS.md](PROMPTS.md).

Other commands:

```bash
npm test             # guardrail tests + the no-answer rule checked on all 120 questions
npm run eval         # regenerates EVAL.md
npm run drafts       # prints every draft (add IDs to filter: npm run drafts Q-001 Q-013)
```

## Code map

| Path | What it does |
|---|---|
| `data/products.csv`, `data/questions.csv` | Catalog snapshot (16 Nov 2026) and shopper questions (19 Oct to 16 Nov 2026) |
| `src/lib/drafter/policy.ts` | The no-answer rule and all fixed wording |
| `src/lib/drafter/rules.ts` | Offline drafter |
| `PROMPTS.md` | The build prompt and the drafting prompt, with the reason for each rule |
| `.env.example` | Where the OpenRouter drafter and judge keys go (copy to `.env.local`) |
| `src/lib/openrouter.ts` | OpenRouter connection shared by the drafter and the judge |
| `src/lib/drafter/provider.ts` | Picks OpenRouter, Anthropic or offline rules from the env file |
| `src/lib/drafter/claude.ts` | AI drafter: the drafting prompt and structured output |
| `src/lib/drafter/verify.ts` | Guardrails every AI draft must pass |
| `src/lib/drafter/mismatch.ts` | Detects when the shopper names a different product |
| `src/lib/drafter/ingredients.ts` | Shopper word → label name dictionary |
| `src/lib/eval.ts` | Scoring and answer-key checks |
| `src/lib/judge.ts` | AI judge: its key, prompt, criteria and output checks |
| `src/lib/judge-store.ts` | Saved judge grades (JUDGE.json), so a stopped run can carry on |
| `scripts/judge.ts` | `npm run judge`: grades drafts, saves grades to JUDGE.json and writes JUDGE.md |
| `src/app/inbox.tsx` | Merchant inbox UI |
| `src/app/api/draft/route.ts` | `POST /api/draft` returns a draft; never sends anything |

## Limits and next steps

- **Live testing so far (21 Dec 2026):** one AI draft through OpenRouter (Q-119) passed every page check. The AI judge runs on the free model `nvidia/nemotron-3.5-super-vl:free`. Its first run passed 6 of 8 sample rule-based drafts and caught two real problems. **Q-024** told a shopper with a tree-nut allergy there were "no nut oils" while the balm contains coconut oil. **Q-119** didn't say the page doesn't name the preservatives. Both are fixed, and the re-run passed all 13 drafts it graded. On 22 Dec the judge started on all 120: it graded 54 (Q-001 to Q-054) before the free model's daily limit stopped it, and 51 passed. It flagged three drafts, all now fixed: Q-022 (the shopper asked about "the calming gel" on the sunscreen stick's page; the "Quick check first" notice now says the page doesn't cover the product they named), Q-029 (a shopper who reacts to wool wasn't told the page's allergen note, "Contains lanolin (from sheep's wool)."; it's now quoted) and Q-051 ("can be made from coconut" isn't on the page; the draft now only says coconut isn't named and asks the merchant, and AI drafts making that kind of claim are rejected). The changed drafts and the remaining questions are graded on the next run (see [JUDGE.md](JUDGE.md)). AI drafts need OpenRouter credit (the account had none). Drafter requests are capped at 1,500 tokens to fit a small balance; any failure, including no credit, falls back to the rule-based draft with a note saying why.
- The offline drafter matches English phrasing with rules. Unusual wording can lead to a holding line instead of an answer. That's the safe failure mode, but it costs the merchant time.
- **The biggest lever is a second approved source.** 70 of 120 drafts need merchant input, mostly for shipping, stock, returns and certifications. Letting merchants write store-wide answers once (shipping, returns, cruelty-free status) and adding them as an approved source would turn many holding lines into full answers without loosening the rule.
- To pilot with merchants, measure: approve rate without edits, edit size, time from chat to reply, and any reply a merchant had to correct after sending.
- Production needs Shopify Inbox integration (read chats, post approved replies), authentication, and per-store product data instead of CSVs.
