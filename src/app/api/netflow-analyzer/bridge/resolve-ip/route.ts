import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { allowBridgeOrigin, hasBridgeKey } from "@/lib/services/netflow/bridge-auth";
import { storeResolveIpSnapshot } from "@/lib/services/netflow/bridge";
import { NETFLOW_BASE_URL } from "@/lib/services/netflow/analyzer";
import type { NetflowResolveIpRow } from "@/lib/types/netflow-analyzer";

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
  const body = (await req.json().catch(() => ({}))) as {
    groupId?: string;
    groupName?: string;
    items?: NetflowResolveIpRow[];
    sourceUrl?: string;
  };
  const groupId = String(body.groupId || "").trim();
  const groupName = String(body.groupName || "").trim();
  const items = Array.isArray(body.items) ? body.items.slice(0, 5000) : [];
  if (!groupId || !groupName || items.length === 0) {
    return NextResponse.json({ error: "groupId, groupName, dan items wajib diisi" }, { status: 400 });
  }
  const sourceUrl = String(body.sourceUrl || "");
  if (sourceUrl && !sourceUrl.startsWith(NETFLOW_BASE_URL)) {
    return NextResponse.json({ error: "Source URL tidak diizinkan" }, { status: 400 });
  }
  const clean = items.filter((item) => item && typeof item.name === "string" && item.name.trim()).map((item) => ({
    name: String(item.name).trim().slice(0, 300),
    traffic: item.traffic ? String(item.traffic).slice(0, 100) : null,
    trafficPercent: item.trafficPercent ? String(item.trafficPercent).slice(0, 100) : null,
    raw: undefined,
  }));
  if (clean.length === 0) return NextResponse.json({ error: "Tidak ada baris Resolve IP yang valid" }, { status: 400 });
  const snapshot = storeResolveIpSnapshot(groupId.slice(0, 200), groupName.slice(0, 300), clean, sourceUrl || null);
  audit(null, "netflow.bridge.resolve_ip", "netflow", snapshot.id, { groupId, groupName, count: clean.length });
  const res = NextResponse.json({ ok: true, count: clean.length, fetchedAt: snapshot.fetchedAt });
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}
