import { apiError, requireApiAdmin } from "@/lib/api";
import { ensureBridgeKey, getBridgeKeyForDisplay, rotateBridgeKey } from "@/lib/services/astranet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
    ensureBridgeKey();
    return Response.json({ key: getBridgeKeyForDisplay() });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiAdmin(req);
    const key = rotateBridgeKey(user);
    return Response.json({ key });
  } catch (err) {
    return apiError(err);
  }
}
