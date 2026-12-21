# AI judge report

Judge model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter (key: `OPENROUTER_JUDGE_API_KEY`). Drafter: offline rules (this run graded the rule-based drafts, because the OpenRouter account had no credit for paid AI drafts).

The judge grades each draft against the product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md).

**6 of 8 drafts pass every criterion (75%).**

| Criterion | Pass rate |
|---|---|
| Grounded in the page | 88% |
| No false assurance | 88% |
| Answers what the page covers | 100% |
| Honest about gaps | 88% |
| Right product | 100% |
| Ready to send | 88% |

| Question | Product | Drafter | Verdict | What to fix |
|---|---|---|---|---|
| Q-001 | Baby Bottom Balm | rules | pass | Ready to send. |
| Q-013 | Tinted Mineral Sunscreen SPF 30 | rules | pass | Ready to send. |
| Q-024 | Lavender Sleep Balm | rules | fail | The draft must be rewritten to stop implying the balm is nut-free or safe for Elena’s tree-nut allergy and should only state what the page shows, such as the presence of coconut oil. |
| Q-025 | Charcoal Cleansing Bar | rules | pass | Ready to send. |
| Q-035 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-118 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-119 | Sport Sunscreen Stick SPF 50 | rules | fail | The draft needs a holding line stating the product page doesn't cover which ingredients act as preservatives. |
| Q-120 | Ceramide Barrier Cream | rules | pass | Ready to send. |

## Failed criteria

- **Q-024**, Grounded in the page: The draft states the ingredient list has no nut oils or nut extracts, but the page lists Coconut Oil and flags coconut in its allergen statement, so that claim is not fully supported.
- **Q-024**, No false assurance: It effectively promises the balm is free of nut oils/nut extracts and implies safety for Elena’s tree-nut allergy, which the page never states.
- **Q-024**, Ready to send: It overpromises allergy safety and contradicts itself by ruling out nut oils while flagging coconut oil as potentially relevant, so a merchant should not send it as is.
- **Q-119**, Honest about gaps: The page doesn't identify which ingredients act as preservatives, but the draft has no holding line naming that gap.
