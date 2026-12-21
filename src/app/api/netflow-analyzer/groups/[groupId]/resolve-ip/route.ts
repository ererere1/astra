import { apiError, requireApiUser } from "@/lib/api";
import { getIpGroupResolveIp } from "@/lib/services/netflow/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ groupId: string }> }) {
  try {
    requireApiUser(req);
    const { groupId } = await ctx.params;
    const url = new URL(req.url);
    const groupName = url.searchParams.get("name");
    const result = await getIpGroupResolveIp({ groupId: decodeURIComponent(groupId), groupName });
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}
