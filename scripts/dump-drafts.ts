// Prints every rule-based draft. Usage: npx tsx scripts/dump-drafts.ts [Q-001 Q-002 ...]
import { getProduct, getQuestions } from "../src/lib/data";
import { draftWithRules } from "../src/lib/drafter/rules";

const only = process.argv.slice(2);
for (const q of getQuestions()) {
  if (only.length && !only.includes(q.question_id)) continue;
  const p = getProduct(q.product_id)!;
  const { draft } = draftWithRules(q, p);
  console.log(`\n=== ${q.question_id} | ${p.product_id} ${p.title} | ${draft.coverage} | flags: ${draft.flags.join(",") || "-"} | csv answerable=${q.answerable_from_page}`);
  console.log(`Q: ${q.question_text}`);
  console.log(draft.reply.split("\n").filter((l) => l && !/^(Hi |Thanks,|Inbox Pilot)/.test(l)).join("\n"));
}
