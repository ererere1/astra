import { apiError, requireApiUser } from "@/lib/api";
import { buildDraftFromMessage } from "@/lib/services/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const messageId = Number(url.searchParams.get("messageId") || "0");
    if (!messageId) return Response.json({ error: "messageId wajib diisi" }, { status: 400 });
    const result = buildDraftFromMessage(messageId);
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}
