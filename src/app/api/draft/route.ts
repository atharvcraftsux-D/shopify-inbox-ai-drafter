import { draftReply } from "@/lib/drafter";

/**
 * POST /api/draft  { questionId: string, fresh?: boolean }
 * Returns a draft for merchant review. This endpoint never sends anything to
 * the shopper; sending happens only when the merchant approves in the inbox.
 */
export async function POST(request: Request) {
  let body: { questionId?: unknown; fresh?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  if (typeof body.questionId !== "string") {
    return Response.json({ error: "questionId is required" }, { status: 400 });
  }
  const draft = await draftReply(body.questionId, { fresh: body.fresh === true });
  if (!draft) return Response.json({ error: "Unknown question" }, { status: 404 });
  return Response.json(draft);
}
