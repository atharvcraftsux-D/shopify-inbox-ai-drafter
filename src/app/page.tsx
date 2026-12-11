import { connection } from "next/server";
import { Suspense } from "react";
import { getProduct, getQuestions } from "@/lib/data";
import { draftRulesOnly, engineLabel, engineMode } from "@/lib/drafter";
import Inbox, { type Conversation } from "./inbox";

export default function Home() {
  return (
    <Suspense fallback={<div className="grid h-screen place-items-center text-sm text-zinc-500">Loading inbox…</div>}>
      <InboxLoader />
    </Suspense>
  );
}

async function InboxLoader() {
  // Run at request time, so the engine follows the server's current API-key setting.
  await connection();

  const conversations: Conversation[] = getQuestions()
    .map((q) => {
      const product = getProduct(q.product_id)!;
      return {
        // Only what a live inbox would have; the CSV's evaluation labels stay on the server.
        id: q.question_id,
        receivedAt: q.chat_received_at,
        shopper: q.shopper_first_name,
        text: q.question_text,
        product,
        draft: draftRulesOnly(q.question_id)!,
      };
    })
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  return <Inbox conversations={conversations} engine={engineMode()} engineLabel={engineLabel()} />;
}
