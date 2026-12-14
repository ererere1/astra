import { NextResponse } from "next/server";
import { ensureBridgeKey, validateBridgeKey } from "@/lib/services/astranet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function allowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  if (origin.startsWith("chrome-extension://")) return true;
  if (origin.startsWith("moz-extension://")) return true;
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
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Astranet-Key",
      "Vary": "Origin",
    },
  });
}

export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowedOrigin(origin)) return NextResponse.json({ error: "Origin tidak diizinkan" }, { status: 403 });
  ensureBridgeKey();
  const key = req.headers.get("x-astranet-key") || "";
  const ok = validateBridgeKey(key);
  const res = NextResponse.json({ ok, app: "astra-asset-delivery", astranetBridge: true });
  if (origin) { res.headers.set("Access-Control-Allow-Origin", origin); res.headers.set("Vary", "Origin"); }
  return res;
}
