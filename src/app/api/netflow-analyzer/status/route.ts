import { apiError, requireApiUser } from "@/lib/api";
import { checkNetflowStatus } from "@/lib/services/netflow/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const status = await checkNetflowStatus();
    return Response.json(status);
  } catch (err) {
    return apiError(err);
  }
}
