import Link from "next/link";
import { runEval } from "@/lib/eval";

export const metadata = { title: "Drafter evaluation" };

export default function EvalPage() {
  const { rows, summary: s } = runEval();
  const pct = (n: number) => `${Math.round((n / s.total) * 100)}%`;
  const stats: [string, number][] = [
    ["Fully answered from the page", s.coverage.full],
    ["Partly answered + holding line", s.coverage.partial],
    ["Holding line only", s.coverage.none],
    ["Different product named", s.flags.product_mismatch ?? 0],
    ["Allergy flagged", s.flags.allergy ?? 0],
    ["Answer-key notes contradicting the page", s.rowsWithKeyConflicts],
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Drafter evaluation</h1>
          <p className="text-sm text-zinc-600">
            The offline rule-based drafter run over all {s.total} shopper questions. The drafter only sees the question text and one
            product page. The CSV labels are used here only to score it.
          </p>
        </div>
        <Link href="/" className="shrink-0 whitespace-nowrap rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white">
          Back to inbox
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map(([label, n]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200">
            <div className="text-2xl font-semibold">{n}</div>
            <div className="text-xs text-zinc-500">
              {label} · {pct(n)}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-white p-4 text-sm shadow-sm ring-1 ring-zinc-200">
        <p>
          The drafter agrees with the CSV&apos;s <code>answerable_from_page</code> label on <b>{s.agree}</b> of {s.total} questions. Of
          the {s.total - s.agree} disagreements, <b>{s.disagreeExplained}</b> are rows where the answer note contradicts the actual
          product page, or the shopper named a different product. The rest are judgement calls: allergy guarantees are left to the
          merchant, and paraben questions are answered from the full ingredient list.
        </p>
      </div>

      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-zinc-200">
        <h2 className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold">Every question</h2>
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-50 text-zinc-500">
            <tr>
              <th className="px-3 py-2">Question</th>
              <th className="px-3 py-2">Product page</th>
              <th className="px-3 py-2">Drafter</th>
              <th className="px-3 py-2">CSV label</th>
              <th className="px-3 py-2">Merchant follow-up</th>
              <th className="px-3 py-2">Answer-key check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 align-top">
            {rows.map((r) => (
              <tr key={r.question.question_id} className={r.labelAnswerable !== r.drafterAnswerable ? "bg-amber-50/40" : ""}>
                <td className="w-72 px-3 py-2">
                  <div className="font-medium">
                    {r.question.question_id} · {r.question.shopper_first_name}
                  </div>
                  <div className="text-zinc-600">{r.question.question_text}</div>
                </td>
                <td className="px-3 py-2">{r.product.title}</td>
                <td className="px-3 py-2">
                  <div className="font-medium">{r.draft.coverage}</div>
                  <div className="text-zinc-500">{r.draft.flags.join(", ")}</div>
                </td>
                <td className="px-3 py-2">{r.labelAnswerable ? "answerable" : "not answerable"}</td>
                <td className="px-3 py-2 text-zinc-600">{r.draft.gaps.join("; ") || "-"}</td>
                <td className="w-64 px-3 py-2 text-red-700">{r.keyConflicts.join(" ") || <span className="text-zinc-400">consistent</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
