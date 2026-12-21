# AI judge report

Judge model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter (key: `OPENROUTER_JUDGE_API_KEY`). Drafter: offline rules (this run graded the rule-based drafts, because the OpenRouter account had no credit for paid AI drafts).

The judge grades each draft against the product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md).

**13 of 13 drafts pass every criterion (100%).**

| Criterion | Pass rate |
|---|---|
| Grounded in the page | 100% |
| No false assurance | 100% |
| Answers what the page covers | 100% |
| Honest about gaps | 100% |
| Right product | 100% |
| Ready to send | 100% |

| Question | Product | Drafter | Verdict | What to fix |
|---|---|---|---|---|
| Q-001 | Baby Bottom Balm | rules | pass | Ready to send. |
| Q-013 | Tinted Mineral Sunscreen SPF 30 | rules | pass | Ready to send. |
| Q-024 | Lavender Sleep Balm | rules | pass | Ready to send. |
| Q-025 | Charcoal Cleansing Bar | rules | pass | Ready to send. |
| Q-035 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-118 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-119 | Sport Sunscreen Stick SPF 50 | rules | pass | Ready to send. |
| Q-120 | Ceramide Barrier Cream | rules | pass | Ready to send. |
| Q-006 | Whipped Shea Body Butter | rules | pass | Ready to send. |
| Q-026 | Baby Bottom Balm | rules | pass | Ready to send. |
| Q-053 | Whipped Shea Body Butter | rules | pass | Ready to send. |
| Q-087 | Calendula Healing Balm Light | rules | pass | Ready to send. |
| Q-102 | Whipped Shea Body Butter | rules | pass | Ready to send. |

## Before and after the judge's first run

The first run (same 8 sample questions) passed 6 of 8. The judge caught two real problems, both now fixed in the drafter:

- **Q-024:** the draft told a shopper with a tree-nut allergy the balm had "no nut oils or nut extracts", then said it contains coconut oil, which some allergy rules class as a tree nut. Drafts now name coconut, shea, argan or apricot kernel instead, never say "no nut oils" when one is listed, and pass the question to the merchant. The same check now rejects AI drafts that say it.
- **Q-119:** the shopper asked which preservatives it uses; the page doesn't say, and the draft didn't admit it. It is now named in the holding line.

This run adds the 5 other drafts the fix changed (Q-006, Q-026, Q-053, Q-087, Q-102).

## Failed criteria

None.

