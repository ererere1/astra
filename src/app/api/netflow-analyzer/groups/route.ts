import { apiError, requireApiUser } from "@/lib/api";
import { searchIpGroups } from "@/lib/services/netflow/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim();
    const result = await searchIpGroups(q);
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}
