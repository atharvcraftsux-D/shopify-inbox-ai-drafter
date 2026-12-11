"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/data";
import type { Draft, Flag } from "@/lib/drafter/types";
import { FIELD_LABELS, PAGE_FIELDS, type PageField } from "@/lib/fields";

export interface Conversation {
  id: string;
  receivedAt: string;
  shopper: string;
  text: string;
  product: Product;
  draft: Draft;
}

interface Approval {
  text: string;
  at: string;
  edited: boolean;
}

type Filter = "all" | "ready" | "needs_input" | "flagged" | "approved";

const STORAGE_KEY = "reply-drafter.approvals.v1";

const FLAG_INFO: Record<Flag, { label: string; className: string }> = {
  product_mismatch: { label: "Different product named", className: "bg-violet-100 text-violet-800" },
  allergy: { label: "Allergy", className: "bg-red-100 text-red-800" },
  health: { label: "Health", className: "bg-sky-100 text-sky-800" },
  order_issue: { label: "Order issue", className: "bg-orange-100 text-orange-800" },
};

function formatTime(iso: string) {
  return (
    new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

function money(price: string) {
  const n = Number(price);
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : price;
}

/** Renders text with every quote that appears in it highlighted. */
function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const q of quotes) {
    const needle = q.trim().toLowerCase();
    if (!needle) continue;
    let from = 0;
    let i: number;
    while ((i = lower.indexOf(needle, from)) !== -1) {
      ranges.push([i, i + needle.length]);
      from = i + needle.length;
    }
  }
  if (!ranges.length) return <>{text || <span className="italic text-zinc-400">(empty on this page)</span>}</>;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  const parts: React.ReactNode[] = [];
  let pos = 0;
  merged.forEach(([s, e], k) => {
    if (s > pos) parts.push(text.slice(pos, s));
    parts.push(<mark key={k}>{text.slice(s, e)}</mark>);
    pos = e;
  });
  if (pos < text.length) parts.push(text.slice(pos));
  return <>{parts}</>;
}

function statusOf(draft: Draft, approval?: Approval) {
  if (approval) return { key: "approved" as const, label: "Approved", dot: "bg-zinc-400" };
  if (draft.gaps.length) return { key: "needs_input" as const, label: "Needs your input", dot: "bg-amber-500" };
  return { key: "ready" as const, label: "Ready to review", dot: "bg-emerald-500" };
}

export default function Inbox({
  conversations,
  engine,
  engineLabel,
}: {
  conversations: Conversation[];
  engine: "claude" | "rules";
  engineLabel: string;
}) {
  const [selectedId, setSelectedId] = useState(conversations[0]?.id);
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(conversations.map((c) => [c.id, c.draft])),
  );
  const [fetched, setFetched] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [approvals, setApprovals] = useState<Record<string, Approval>>({});

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time load from browser storage
      if (saved) setApprovals(JSON.parse(saved));
    } catch {
      /* ignore broken storage */
    }
  }, []);

  const saveApprovals = (next: Record<string, Approval>) => {
    setApprovals(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked: approvals stay for this session */
    }
  };

  const fetchDraft = async (id: string, fresh: boolean) => {
    setLoading(id);
    try {
      const res = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: id, fresh }),
      });
      if (res.ok) {
        const d: Draft = await res.json();
        setDrafts((m) => ({ ...m, [id]: d }));
        setEdits((m) => {
          const next = { ...m };
          delete next[id];
          return next;
        });
      }
    } finally {
      setFetched((m) => ({ ...m, [id]: true }));
      setLoading((cur) => (cur === id ? null : cur));
    }
  };

  // With Claude configured, get an AI draft the first time a conversation is opened.
  const select = (id: string) => {
    setSelectedId(id);
    if (engine === "claude" && !fetched[id] && loading !== id) void fetchDraft(id, false);
  };
  useEffect(() => {
    const first = conversations[0]?.id;
    if (engine !== "claude" || !first) return;
    const t = setTimeout(() => void fetchDraft(first, false), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const c = { all: 0, ready: 0, needs_input: 0, flagged: 0, approved: 0 };
    for (const conv of conversations) {
      const d = drafts[conv.id];
      const s = statusOf(d, approvals[conv.id]).key;
      c.all++;
      c[s]++;
      if (d.flags.length && s !== "approved") c.flagged++;
    }
    return c;
  }, [conversations, drafts, approvals]);

  const visible = conversations.filter((c) => {
    const d = drafts[c.id];
    const s = statusOf(d, approvals[c.id]).key;
    if (filter === "all") return true;
    if (filter === "flagged") return d.flags.length > 0 && s !== "approved";
    return s === filter;
  });

  const selected = conversations.find((c) => c.id === selectedId);
  const draft = selected ? drafts[selected.id] : undefined;
  const approval = selected ? approvals[selected.id] : undefined;
  const text = selected && draft ? (edits[selected.id] ?? draft.reply) : "";
  const isEdited = !!selected && !!draft && edits[selected.id] !== undefined && edits[selected.id] !== draft.reply;
  const isLoading = !!selected && loading === selected.id;

  const approve = () => {
    if (!selected || !text.trim()) return;
    saveApprovals({ ...approvals, [selected.id]: { text, at: new Date().toISOString(), edited: isEdited } });
    // Move to the next conversation that still needs a decision.
    const at = visible.findIndex((c) => c.id === selected.id);
    const ordered = [...visible.slice(at + 1), ...visible.slice(0, Math.max(at, 0))];
    const next = ordered.find((c) => !approvals[c.id]);
    if (next) select(next.id);
  };
  const undo = () => {
    if (!selected) return;
    const next = { ...approvals };
    delete next[selected.id];
    saveApprovals(next);
  };

  const tabs: { key: Filter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "ready", label: "Ready" },
    { key: "needs_input", label: "Needs input" },
    { key: "flagged", label: "Flagged" },
    { key: "approved", label: "Approved" },
  ];

  return (
    <div className="flex h-full min-h-screen flex-col">
      {/* Top bar */}
      <header className="flex items-center gap-4 border-b border-zinc-800 bg-zinc-900 px-5 py-3 text-white">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-brand text-sm font-bold">IP</span>
          <div>
            <div className="text-sm font-semibold leading-tight">Inbox · Reply drafter</div>
            <div className="text-xs text-zinc-400">Inbox Pilot Dev Store</div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs">
          <span className="rounded-full bg-zinc-800 px-3 py-1 text-zinc-300" title="Which engine writes the drafts">
            {engineLabel}
          </span>
          <span className="hidden text-zinc-400 md:inline">Drafts only. Nothing is sent until you approve.</span>
          <Link href="/eval" className="rounded-md border border-zinc-700 px-3 py-1 text-zinc-200 hover:bg-zinc-800">
            Evaluation
          </Link>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Conversation list */}
        <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-200 bg-white">
          <div className="flex flex-wrap gap-1 border-b border-zinc-200 p-2">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={`rounded-md px-2 py-1 text-xs font-medium ${
                  filter === t.key ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {t.label} <span className="opacity-60">{counts[t.key]}</span>
              </button>
            ))}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {visible.map((c) => {
              const d = drafts[c.id];
              const s = statusOf(d, approvals[c.id]);
              return (
                <li key={c.id}>
                  <button
                    onClick={() => select(c.id)}
                    className={`block w-full border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 ${
                      c.id === selectedId ? "bg-emerald-50/60" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} title={s.label} />
                      <span className="text-sm font-semibold">{c.shopper || "Shopper"}</span>
                      <span className="ml-auto text-[11px] text-zinc-400">{c.id}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-zinc-500">{c.product.title}</div>
                    <div className="mt-1 line-clamp-2 text-xs text-zinc-700">{c.text}</div>
                    {d.flags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {d.flags.map((f) => (
                          <span key={f} className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${FLAG_INFO[f].className}`}>
                            {FLAG_INFO[f].label}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
            {visible.length === 0 && <li className="p-6 text-center text-sm text-zinc-500">Nothing here.</li>}
          </ul>
        </aside>

        {/* Conversation + draft */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          {selected && draft ? (
            <div className="mx-auto max-w-3xl space-y-4 p-6">
              <div className="flex items-baseline justify-between">
                <h1 className="text-lg font-semibold">{selected.shopper || "Shopper"}</h1>
                <span className="text-xs text-zinc-500">
                  {selected.id} · {formatTime(selected.receivedAt)}
                </span>
              </div>
              <div className="text-xs text-zinc-500">
                Chat started on <span className="font-medium text-zinc-700">{selected.product.title}</span>{" "}
                <span className="text-zinc-400">({selected.product.page_url})</span>
              </div>

              {/* Shopper message */}
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-zinc-200">
                {selected.text}
              </div>

              {/* Draft card */}
              <section className="rounded-xl bg-white shadow-sm ring-1 ring-zinc-200">
                <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2.5">
                  <h2 className="text-sm font-semibold">
                    {approval ? "Your approved reply" : "Suggested reply"}
                    <span className="ml-2 text-xs font-normal text-zinc-400">
                      {draft.engine === "claude" ? "written by Claude, checked against the page" : "rule-based draft"}
                    </span>
                  </h2>
                  {!approval && (
                    <span className="text-xs text-zinc-500">{statusOf(draft).label}</span>
                  )}
                </div>

                <div className="space-y-2 px-4 pt-3">
                  <Banners draft={draft} product={selected.product} />
                </div>

                {approval ? (
                  <div className="p-4">
                    <div className="whitespace-pre-wrap rounded-lg bg-emerald-50 p-3 text-sm ring-1 ring-emerald-200">{approval.text}</div>
                    <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
                      <span>
                        Approved {formatTime(approval.at)}
                        {approval.edited ? " · edited by you" : ""}. In this prototype, approving records the reply instead of posting it to
                        Shopify Inbox.
                      </span>
                      <button onClick={undo} className="rounded-md px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-100">
                        Undo
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4">
                    {isLoading ? (
                      <div className="h-56 animate-pulse rounded-lg bg-zinc-100 p-3 text-sm text-zinc-400">Claude is drafting from the product page…</div>
                    ) : (
                      <textarea
                        value={text}
                        onChange={(e) => setEdits((m) => ({ ...m, [selected.id]: e.target.value }))}
                        rows={Math.min(18, Math.max(8, text.split("\n").length + Math.ceil(text.length / 90)))}
                        className="w-full resize-y rounded-lg border border-zinc-300 p-3 text-sm leading-relaxed focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                        aria-label="Reply to send"
                      />
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        onClick={approve}
                        disabled={isLoading || !text.trim()}
                        className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                      >
                        Approve &amp; send
                      </button>
                      <button
                        onClick={() => fetchDraft(selected.id, true)}
                        disabled={isLoading}
                        className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 ring-1 ring-zinc-300 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        Redraft
                      </button>
                      {isEdited && (
                        <button
                          onClick={() =>
                            setEdits((m) => {
                              const n = { ...m };
                              delete n[selected.id];
                              return n;
                            })
                          }
                          className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
                        >
                          Undo my edits
                        </button>
                      )}
                      <span className="ml-auto text-xs text-zinc-500">Nothing is sent until you approve.</span>
                    </div>
                  </div>
                )}
              </section>

              {/* Product page inline on narrower screens */}
              <details className="rounded-xl bg-white shadow-sm ring-1 ring-zinc-200 xl:hidden">
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Product page (the only source the drafter uses)</summary>
                <ProductPanel product={selected.product} quotes={draft.evidence} />
              </details>

              {/* Sources */}
              <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-zinc-200">
                <h2 className="text-sm font-semibold">Where each fact comes from</h2>
                {draft.evidence.length ? (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {draft.evidence.map((e, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="w-32 shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-500">{FIELD_LABELS[e.field]}</span>
                        <span className="text-zinc-800">“{e.quote}”</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-zinc-500">No facts from the page are used in this reply. It is a holding reply only.</p>
                )}
              </section>
            </div>
          ) : (
            <div className="grid h-full place-items-center text-sm text-zinc-500">Select a conversation.</div>
          )}
        </main>

        {/* Product page: the only source */}
        {selected && draft && (
          <aside className="hidden w-96 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white xl:block">
            <div className="border-b border-zinc-100 px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Product page</div>
              <div className="text-xs text-zinc-500">The only source the drafter is allowed to use. Highlights show what the reply quotes.</div>
            </div>
            <ProductPanel product={selected.product} quotes={draft.evidence} />
          </aside>
        )}
      </div>
    </div>
  );
}

function Banners({ draft, product }: { draft: Draft; product: Product }) {
  const items: { tone: string; title: string; body: string }[] = [];
  if (draft.coverage === "full") {
    items.push({
      tone: "bg-emerald-50 text-emerald-900 ring-emerald-200",
      title: "Answered from the product page",
      body: "Every fact below is quoted from this product's page. Read it, then approve.",
    });
  } else {
    items.push({
      tone: "bg-amber-50 text-amber-900 ring-amber-200",
      title: draft.coverage === "partial" ? "Partly answered. Needs your input." : "The product page can't answer this",
      body: `The page doesn't cover: ${draft.gaps.join("; ")}. The draft tells the shopper you're checking. Add the answer yourself, or send it as is and follow up.`,
    });
  }
  if (draft.flags.includes("product_mismatch")) {
    items.push({
      tone: "bg-violet-50 text-violet-900 ring-violet-200",
      title: "Shopper named a different product",
      body: `They mentioned "${draft.mentionedProduct ?? "another product"}", but this chat came from the ${product.title} page. The draft answers for this page and asks them to confirm.`,
    });
  }
  if (draft.flags.includes("allergy")) {
    items.push({
      tone: "bg-red-50 text-red-900 ring-red-200",
      title: "Allergy mentioned",
      body: "Check the ingredient list on the right before approving. The draft never calls a product allergen-free or safe.",
    });
  }
  if (draft.flags.includes("health")) {
    items.push({
      tone: "bg-sky-50 text-sky-900 ring-sky-200",
      title: "Health question",
      body: "Pregnancy, babies or medical use. The draft gives no advice the page doesn't give.",
    });
  }
  if (draft.flags.includes("order_issue")) {
    items.push({
      tone: "bg-orange-50 text-orange-900 ring-orange-200",
      title: "Order issue",
      body: "This needs an action from you (refund, replacement or return), not only a reply.",
    });
  }
  if (draft.engineNote) {
    items.push({ tone: "bg-zinc-50 text-zinc-700 ring-zinc-200", title: "Engine note", body: draft.engineNote });
  }
  return (
    <>
      {items.map((it, i) => (
        <div key={i} className={`rounded-lg px-3 py-2 text-xs ring-1 ${it.tone}`}>
          <div className="font-semibold">{it.title}</div>
          <div className="mt-0.5 opacity-90">{it.body}</div>
        </div>
      ))}
    </>
  );
}

function ProductPanel({ product, quotes }: { product: Product; quotes: { field: PageField; quote: string }[] }) {
  return (
    <dl className="divide-y divide-zinc-100 text-sm">
      {PAGE_FIELDS.map((f) => {
        const value = f === "price" ? money(product.price) : product[f];
        const fieldQuotes = quotes.filter((q) => q.field === f).map((q) => (f === "price" ? money(q.quote) : q.quote));
        return (
          <div key={f} className="px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{FIELD_LABELS[f]}</dt>
            <dd className="mt-1 leading-relaxed text-zinc-800">
              <Highlighted text={value} quotes={fieldQuotes} />
            </dd>
          </div>
        );
      })}
      <div className="px-4 py-3 text-xs text-zinc-400">
        {product.product_id} · last updated {product.last_updated}
      </div>
    </dl>
  );
}
