import { NextResponse } from "next/server";
import { allowBridgeOrigin, hasBridgeKey } from "@/lib/services/netflow/bridge-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowBridgeOrigin(origin)) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin || "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Astranet-Key",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    },
  });
}

export async function GET(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowBridgeOrigin(origin)) return NextResponse.json({ error: "Origin tidak diizinkan" }, { status: 403 });
  const ok = hasBridgeKey(req);
  const res = NextResponse.json({ ok, app: "astra-asset-delivery", netflowBridge: true });
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}
