import { apiError, requireApiUser } from "@/lib/api";
import { audit } from "@/lib/db";
import { storeBridgeStatus } from "@/lib/services/netflow/bridge";
import { NETFLOW_BASE_URL } from "@/lib/services/netflow/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    requireApiUser(req);
    storeBridgeStatus({
      url: NETFLOW_BASE_URL,
      reachable: true,
      loginRequired: false,
      page: "Wi-Fi CropAi (dikonfirmasi pengguna)",
      checkedAt: new Date().toISOString(),
    });
    audit(null, "netflow.bridge.confirm", "netflow", null, { network: "CropAi", reachable: true });
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
