import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { audit } from "@/lib/db";
import { ensureBridgeKey, extractAndStoreMessage, ingestAstranetMessages, validateBridgeKey } from "@/lib/services/astranet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function allowedOrigin(origin: string | null): boolean {
  if (!origin) return true; // extension/service-worker may omit origin; key still required
  if (origin.startsWith("chrome-extension://")) return true;
  if (origin.startsWith("moz-extension://")) return true;
  const configured = (process.env.APP_ORIGIN || "").trim();
  if (configured && origin === configured) return true;
  // same-host dev access
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  return false;
}

export async function OPTIONS(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowedOrigin(origin)) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin || "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Astranet-Key",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  });
}

export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (!allowedOrigin(origin)) return NextResponse.json({ error: "Origin tidak diizinkan" }, { status: 403 });
    ensureBridgeKey();
    const key = req.headers.get("x-astranet-key") || "";
    if (!validateBridgeKey(key)) {
      return NextResponse.json({ error: "Kunci bridge tidak valid" }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as { source?: string; messages?: Array<{ externalMessageId?: string; subject?: string; sender?: string; receivedAt?: string; rawMessage: string; detail?: any; inboxMeta?: any }>; autoExtract?: boolean };
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) return NextResponse.json({ error: "messages wajib diisi" }, { status: 400 });
    if (messages.length > 100) return NextResponse.json({ error: "Maksimal 100 pesan per request" }, { status: 400 });

    const result = ingestAstranetMessages(messages, null);
    let extractedCount = 0;
    if (body.autoExtract !== false) {
      for (const item of result.items) {
        try { extractAndStoreMessage(item.id, null); extractedCount++; } catch { /* keep */ }
      }
    }
    audit(null, "astranet.bridge.ingest", "astranet_message", null, { source: body.source || "chrome-extension", received: messages.length, inserted: result.inserted, updated: result.updated, duplicates: result.duplicates, failed: result.failed });

    const res = NextResponse.json({ ok: true, ...result, extractedCount });
    if (origin) {
      res.headers.set("Access-Control-Allow-Origin", origin);
      res.headers.set("Vary", "Origin");
    }
    return res;
  } catch (err) {
    return apiError(err);
  }
}
