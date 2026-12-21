import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { allowBridgeOrigin, hasBridgeKey } from "@/lib/services/netflow/bridge-auth";
import { storeIpGroupsSnapshot } from "@/lib/services/netflow/bridge";
import { NETFLOW_BASE_URL } from "@/lib/services/netflow/analyzer";
import type { NetflowIpGroup } from "@/lib/types/netflow-analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowBridgeOrigin(origin)) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin || "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Astranet-Key",
      Vary: "Origin",
    },
  });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!allowBridgeOrigin(origin)) return NextResponse.json({ error: "Origin tidak diizinkan" }, { status: 403 });
  if (!hasBridgeKey(req)) return NextResponse.json({ error: "Bridge key tidak valid" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { query?: string; items?: NetflowIpGroup[]; sourceUrl?: string };
  const items = Array.isArray(body.items) ? body.items.slice(0, 1000) : [];
  if (items.length === 0) return NextResponse.json({ error: "Tidak ada IP Groups yang dikirim" }, { status: 400 });
  const sourceUrl = String(body.sourceUrl || "");
  if (sourceUrl && !sourceUrl.startsWith(NETFLOW_BASE_URL)) {
    return NextResponse.json({ error: "Source URL tidak diizinkan" }, { status: 400 });
  }
  const clean = items.filter((item) => item && typeof item.name === "string" && item.name.trim()).map((item) => ({
    id: String(item.id || item.name).slice(0, 200),
    name: String(item.name).trim().slice(0, 300),
    speedIn: item.speedIn ? String(item.speedIn).slice(0, 100) : null,
    speedOut: item.speedOut ? String(item.speedOut).slice(0, 100) : null,
    raw: undefined,
  }));
  const snapshot = storeIpGroupsSnapshot(clean, String(body.query || "").slice(0, 120), sourceUrl || null);
  audit(null, "netflow.bridge.groups", "netflow", snapshot.id, { count: clean.length, query: String(body.query || "") });
  const res = NextResponse.json({ ok: true, count: clean.length, fetchedAt: snapshot.fetchedAt });
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}
