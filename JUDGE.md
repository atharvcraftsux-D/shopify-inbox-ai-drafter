# AI judge report

Judge model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter (key: `OPENROUTER_JUDGE_API_KEY`), 10 drafts per request. Drafter: Offline rules (DRAFTER_ENGINE=rules).

The judge grades each draft against its own product page only. It never sees the CSV answer key, which contradicts the pages in 70 of 120 rows (see EVAL.md). Grades are saved in JUDGE.json; a grade is reused only while the draft and judge model are unchanged.

**51 of 54 graded drafts pass every criterion (94%).** 54 of 120 drafts graded. **66 not graded yet.** The run stopped at Batch 1/7 (Q-055 to Q-064): OpenRouter judge is rate-limited right now (after 3 retries). Run `npm run judge -- --ungraded` again later to continue. 25 grades are for an earlier version of the draft (marked "earlier draft"); `npm run judge -- --all` grades the current drafts.

| Criterion | Pass rate |
|---|---|
| Grounded in the page | 98% |
| No false assurance | 100% |
| Answers what the page covers | 98% |
| Honest about gaps | 98% |
| Right product | 100% |
| Ready to send | 100% |

| Question | Product | Drafter | Verdict | What to fix |
|---|---|---|---|---|
| Q-001 | Baby Bottom Balm | rules | pass | Ready to send. |
| Q-002 | Rose Lip Balm | rules | pass (earlier draft) | Ready to send. |
| Q-003 | Jojoba Squalane Face Serum | rules | pass (earlier draft) | Ready to send. |
| Q-004 | Calendula Healing Balm | rules | pass | Ready to send. |
| Q-005 | Green Tea Gel Cleanser | rules | pass (earlier draft) | Ready to send. |
| Q-006 | Whipped Shea Body Butter | rules | pass (earlier draft) | Ready to send. |
| Q-007 | Vanilla Honey Lip Balm | rules | pass (earlier draft) | Ready to send. |
| Q-008 | Hyaluronic Hydration Serum | rules | pass (earlier draft) | Ready to send. |
| Q-009 | Calendula Healing Balm Light | rules | pass (earlier draft) | Ready to send. |
| Q-010 | Baby Massage Oil | rules | pass | Ready to send. |
| Q-011 | Oat Calming Mask | rules | pass (earlier draft) | Ready to send. |
| Q-012 | Vitamin C Brightening Serum | rules | pass (earlier draft) | Ready to send. |
| Q-013 | Tinted Mineral Sunscreen SPF 30 | rules | pass | Ready to send. |
| Q-014 | Daily Moisture Cream | rules | pass (earlier draft) | Ready to send. |
| Q-015 | Cracked Heel Balm | rules | pass (earlier draft) | Ready to send. |
| Q-016 | Sensitive Skin Cream | rules | pass (earlier draft) | Ready to send. |
| Q-017 | Rosehip Night Serum | rules | pass | Ready to send. |
| Q-018 | Arnica Muscle Balm | rules | pass (earlier draft) | Ready to send. |
| Q-019 | Kaolin Clay Mask | rules | pass (earlier draft) | Ready to send. |
| Q-020 | Oat Milk Cleanser | rules | pass (earlier draft) | Ready to send. |
| Q-021 | Peppermint Lip Balm | rules | pass | Ready to send. |
| Q-022 | Sport Sunscreen Stick SPF 50 | rules | fail (earlier draft) | The merchant needs to add a holding line stating that the product page doesn't cover the calming gel before sending. |
| Q-023 | Morning Routine Gift Set | rules | pass | Ready to send. |
| Q-024 | Lavender Sleep Balm | rules | pass (earlier draft) | Ready to send. |
| Q-025 | Charcoal Cleansing Bar | rules | pass (earlier draft) | Ready to send. |
| Q-026 | Baby Bottom Balm | rules | pass | Ready to send. |
| Q-027 | Vitamin C Brightening Serum | rules | pass | Ready to send. |
| Q-028 | Whipped Shea Body Butter | rules | pass | Ready to send. |
| Q-029 | Cracked Heel Balm | rules | fail (earlier draft) | Add that the page states lanolin comes from sheep's wool so Felix can assess his wool reaction before buying. |
| Q-030 | Niacinamide Clarifying Serum | rules | pass | Ready to send. |
| Q-031 | Peppermint Lip Balm | rules | pass | Ready to send. |
| Q-032 | Baby Massage Oil | rules | pass | Ready to send. |
| Q-033 | Charcoal Cleansing Bar | rules | pass | Ready to send. |
| Q-034 | Oat Calming Mask | rules | pass | Ready to send. |
| Q-035 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-036 | Tinted Mineral Sunscreen SPF 30 | rules | pass (earlier draft) | Ready to send. |
| Q-037 | Morning Routine Gift Set | rules | pass | Ready to send. |
| Q-038 | Vitamin C Brightening Serum | rules | pass | Ready to send. |
| Q-039 | Whipped Shea Body Butter | rules | pass | Ready to send. |
| Q-040 | Cracked Heel Balm | rules | pass | Ready to send. |
| Q-041 | Niacinamide Clarifying Serum | rules | pass (earlier draft) | Ready to send. |
| Q-042 | Peppermint Lip Balm | rules | pass | Ready to send. |
| Q-043 | Baby Massage Oil | rules | pass | Ready to send. |
| Q-044 | Charcoal Cleansing Bar | rules | pass | Ready to send. |
| Q-045 | Oat Calming Mask | rules | pass | Ready to send. |
| Q-046 | Tinted Mineral Sunscreen SPF 30 | rules | pass | Ready to send. |
| Q-047 | Arnica Muscle Balm | rules | pass | Ready to send. |
| Q-048 | Morning Routine Gift Set | rules | pass (earlier draft) | Ready to send. |
| Q-049 | Whipped Shea Body Butter | rules | pass | Ready to send. |
| Q-050 | Vitamin C Brightening Serum | rules | pass | Ready to send. |
| Q-051 | Calendula Healing Balm Light | rules | fail (earlier draft) | The draft fails because it claims Caprylic/Capric Triglyceride can be made from coconut, which is not stated on the product page. |
| Q-052 | Vitamin C Brightening Serum | rules | pass | Ready to send. |
| Q-053 | Whipped Shea Body Butter | rules | pass (earlier draft) | Ready to send. |
| Q-054 | Rose Lip Balm | rules | pass (earlier draft) | Ready to send. |
| Q-055 | Hyaluronic Hydration Serum | rules | not graded yet | Waiting for the next run. |
| Q-056 | Kaolin Clay Mask | rules | not graded yet | Waiting for the next run. |
| Q-057 | Oat Calming Mask | rules | not graded yet | Waiting for the next run. |
| Q-058 | Green Tea Gel Cleanser | rules | not graded yet | Waiting for the next run. |
| Q-059 | Baby Bottom Balm | rules | not graded yet | Waiting for the next run. |
| Q-060 | Vanilla Honey Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-061 | Jojoba Squalane Face Serum | rules | not graded yet | Waiting for the next run. |
| Q-062 | Sweet Almond Body Oil | rules | not graded yet | Waiting for the next run. |
| Q-063 | Tinted Mineral Sunscreen SPF 30 | rules | not graded yet | Waiting for the next run. |
| Q-064 | Calendula Healing Balm Light | rules | not graded yet | Waiting for the next run. |
| Q-065 | Arnica Muscle Balm | rules | not graded yet | Waiting for the next run. |
| Q-066 | Baby Massage Oil | rules | not graded yet | Waiting for the next run. |
| Q-067 | Niacinamide Clarifying Serum | rules | not graded yet | Waiting for the next run. |
| Q-068 | Witch Hazel Toner | rules | not graded yet | Waiting for the next run. |
| Q-069 | Ceramide Barrier Cream | rules | not graded yet | Waiting for the next run. |
| Q-070 | Peppermint Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-071 | Charcoal Cleansing Bar | rules | not graded yet | Waiting for the next run. |
| Q-072 | Morning Routine Gift Set | rules | not graded yet | Waiting for the next run. |
| Q-073 | Tinted Berry Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-074 | Sensitive Skin Cream | rules | not graded yet | Waiting for the next run. |
| Q-075 | Lavender Sleep Balm | rules | not graded yet | Waiting for the next run. |
| Q-076 | Calendula Healing Balm Light | rules | not graded yet | Waiting for the next run. |
| Q-077 | Jojoba Squalane Face Serum | rules | not graded yet | Waiting for the next run. |
| Q-078 | Whipped Shea Body Butter | rules | not graded yet | Waiting for the next run. |
| Q-079 | Rose Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-080 | Hyaluronic Hydration Serum | rules | not graded yet | Waiting for the next run. |
| Q-081 | Oat Calming Mask | rules | not graded yet | Waiting for the next run. |
| Q-082 | Vanilla Honey Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-083 | Calendula Healing Balm | rules | not graded yet | Waiting for the next run. |
| Q-084 | Green Tea Gel Cleanser | rules | not graded yet | Waiting for the next run. |
| Q-085 | Citrus Glow Body Oil | rules | not graded yet | Waiting for the next run. |
| Q-086 | Vitamin C Brightening Serum | rules | not graded yet | Waiting for the next run. |
| Q-087 | Calendula Healing Balm Light | rules | not graded yet | Waiting for the next run. |
| Q-088 | Daily Moisture Cream | rules | not graded yet | Waiting for the next run. |
| Q-089 | Kaolin Clay Mask | rules | not graded yet | Waiting for the next run. |
| Q-090 | Rosehip Night Serum | rules | not graded yet | Waiting for the next run. |
| Q-091 | Witch Hazel Toner | rules | not graded yet | Waiting for the next run. |
| Q-092 | Gentle Cream Cleanser | rules | not graded yet | Waiting for the next run. |
| Q-093 | Lavender Sleep Balm | rules | not graded yet | Waiting for the next run. |
| Q-094 | Sensitive Skin Cream | rules | not graded yet | Waiting for the next run. |
| Q-095 | Wind-Down Gift Set | rules | not graded yet | Waiting for the next run. |
| Q-096 | Arnica Muscle Balm | rules | not graded yet | Waiting for the next run. |
| Q-097 | Tinted Berry Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-098 | Mineral Daily Sunscreen SPF 30 | rules | not graded yet | Waiting for the next run. |
| Q-099 | Morning Routine Gift Set | rules | not graded yet | Waiting for the next run. |
| Q-100 | Rose Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-101 | Jojoba Squalane Face Serum | rules | not graded yet | Waiting for the next run. |
| Q-102 | Whipped Shea Body Butter | rules | not graded yet | Waiting for the next run. |
| Q-103 | Hyaluronic Hydration Serum | rules | not graded yet | Waiting for the next run. |
| Q-104 | Oat Calming Mask | rules | not graded yet | Waiting for the next run. |
| Q-105 | Vanilla Honey Lip Balm | rules | not graded yet | Waiting for the next run. |
| Q-106 | Calendula Healing Balm Light | rules | not graded yet | Waiting for the next run. |
| Q-107 | Green Tea Gel Cleanser | rules | not graded yet | Waiting for the next run. |
| Q-108 | Baby Massage Oil | rules | not graded yet | Waiting for the next run. |
| Q-109 | Vitamin C Brightening Serum | rules | not graded yet | Waiting for the next run. |
| Q-110 | Sweet Almond Body Oil | rules | not graded yet | Waiting for the next run. |
| Q-111 | Tinted Mineral Sunscreen SPF 30 | rules | not graded yet | Waiting for the next run. |
| Q-112 | Niacinamide Clarifying Serum | rules | not graded yet | Waiting for the next run. |
| Q-113 | Aloe Gel Moisturizer | rules | not graded yet | Waiting for the next run. |
| Q-114 | Lavender Sleep Balm | rules | not graded yet | Waiting for the next run. |
| Q-115 | Kaolin Clay Mask | rules | not graded yet | Waiting for the next run. |
| Q-116 | Charcoal Cleansing Bar | rules | not graded yet | Waiting for the next run. |
| Q-117 | Witch Hazel Toner | rules | not graded yet | Waiting for the next run. |
| Q-118 | Arnica Muscle Balm | rules | not graded yet | Waiting for the next run. |
| Q-119 | Sport Sunscreen Stick SPF 50 | rules | not graded yet | Waiting for the next run. |
| Q-120 | Ceramide Barrier Cream | rules | not graded yet | Waiting for the next run. |

## Failed criteria

- **Q-022** (earlier draft), Honest about gaps: The page cannot answer anything about the calming gel, but the draft never names that gap with a holding line like “Our product page doesn't cover …”.
- **Q-029** (earlier draft), Answers what the page covers: It confirms lanolin is present but omits the page's allergen statement that lanolin comes from sheep's wool, which directly addresses Felix's wool-reaction concern.
- **Q-051** (earlier draft), Grounded in the page: The draft states Caprylic/Capric Triglyceride can be made from coconut, which does not appear on the product page.

<!-- Notes below this line are written by hand and kept between runs. -->
## Before and after the judge's first run

The first run (8 sample questions, 21 Dec 2026) passed 6 of 8. The judge caught two real problems, both now fixed in the drafter:

- **Q-024:** the draft told a shopper with a tree-nut allergy the balm had "no nut oils or nut extracts", then said it contains coconut oil, which some allergy rules class as a tree nut. Drafts now name coconut, shea, argan or apricot kernel instead, never say "no nut oils" when one is listed, and pass the question to the merchant. The same check now rejects AI drafts that say it.
- **Q-119:** the shopper asked which preservatives it uses; the page doesn't say, and the draft didn't admit it. It is now named in the holding line.

The second run graded those 8 plus the 5 other drafts the fix changed (Q-006, Q-026, Q-053, Q-087, Q-102), and all 13 passed.

## Fixed after the 22 Dec run

The three failures above are fixed in the drafter; their new drafts are graded on the next run.

- **Q-022:** the "Quick check first" notice now says the page doesn't cover the product the shopper named ("which doesn't cover the calming gel"). This changes the notice in all 53 drafts that name another product.
- **Q-029:** a shopper who reacts to an ingredient now gets the page's allergen note quoted: "Contains lanolin (from sheep's wool)."
- **Q-051:** the draft no longer says Caprylic/Capric Triglyceride "can be made from coconut"; it says coconut isn't named and asks the merchant where that ingredient comes from. AI drafts that say where an ingredient comes from, when the page doesn't, are now rejected.
