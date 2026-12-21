import { apiError, requireApiUser } from "@/lib/api";
import { extractAndStoreMessage, ingestAstranetMessages, listAstranetMessages } from "@/lib/services/astranet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const q = url.searchParams.get("q") || undefined;
    const status = url.searchParams.get("status") || undefined;
    const limit = Number(url.searchParams.get("limit") || "80");
    return Response.json({ items: listAstranetMessages({ q, status, limit }) });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiUser(req);
    const body = (await req.json().catch(() => ({}))) as { messages?: Array<{ externalMessageId?: string; subject?: string; sender?: string; receivedAt?: string; rawMessage: string; detail?: any; inboxMeta?: any }>; autoExtract?: boolean };
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) return Response.json({ error: "messages wajib diisi" }, { status: 400 });
    const result = ingestAstranetMessages(messages.slice(0, 200), user);
    const extracted: number[] = [];
    if (body.autoExtract) {
      for (const item of result.items) {
        try { extractAndStoreMessage(item.id, user); extracted.push(item.id); } catch { /* keep item */ }
      }
    }
    return Response.json({ ...result, extractedCount: extracted.length });
  } catch (err) {
    return apiError(err);
  }
}
