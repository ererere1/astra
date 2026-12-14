import { requireApiUser, apiError } from "@/lib/api";
import { getAssetByTag } from "@/lib/services/assets";
import { guessCategory } from "@/lib/documents/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const tag = (url.searchParams.get("tag") || "").trim();
    if (!tag) return Response.json({ asset: null });
    const asset = getAssetByTag(tag);
    return Response.json({
      asset,
      suggestedCategory: asset ? guessCategory(asset.asset_description) : null,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    requireApiUser(req);
    const body = (await req.json().catch(() => ({}))) as { tags?: string[] };
    const tags = Array.isArray(body.tags) ? body.tags.slice(0, 200) : [];
    const found: Array<{ tag: string; asset: ReturnType<typeof getAssetByTag>; suggestedCategory: string | null }> = [];
    const missing: string[] = [];
    for (const raw of tags) {
      const tag = String(raw || "").trim();
      if (!tag) continue;
      const asset = getAssetByTag(tag);
      if (asset) found.push({ tag, asset, suggestedCategory: guessCategory(asset.asset_description) });
      else missing.push(tag);
    }
    return Response.json({ found, missing });
  } catch (err) {
    return apiError(err);
  }
}
