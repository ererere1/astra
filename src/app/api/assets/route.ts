import { requireApiUser, apiError } from "@/lib/api";
import { searchAssets, assetCount } from "@/lib/services/assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const q = url.searchParams.get("q") || "";
    const page = Number(url.searchParams.get("page") || "1");
    const pageSize = Number(url.searchParams.get("pageSize") || "25");
    const result = searchAssets(q, page, Math.min(100, Math.max(1, pageSize)));
    return Response.json({ ...result, totalAssets: assetCount() });
  } catch (err) {
    return apiError(err);
  }
}
