import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { allowBridgeOrigin, hasBridgeKey } from "@/lib/services/netflow/bridge-auth";
import { storeBridgeStatus, type NetflowBridgeStatus } from "@/lib/services/netflow/bridge";
import { NETFLOW_BASE_URL } from "@/lib/services/netflow/analyzer";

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
  const body = (await req.json().catch(() => ({}))) as Partial<NetflowBridgeStatus>;
  const url = String(body.url || "");
  if (!url.startsWith(NETFLOW_BASE_URL)) return NextResponse.json({ error: "URL NetFlow tidak diizinkan" }, { status: 400 });
  const status: NetflowBridgeStatus = {
    url,
    reachable: !!body.reachable,
    loginRequired: !!body.loginRequired,
    page: String(body.page || "").slice(0, 120),
    checkedAt: String(body.checkedAt || new Date().toISOString()),
  };
  storeBridgeStatus(status);
  audit(null, "netflow.bridge.status", "netflow", null, { reachable: status.reachable, loginRequired: status.loginRequired });
  const res = NextResponse.json({ ok: true });
  if (origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}
