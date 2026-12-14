import { apiError, requireApiUser } from "@/lib/api";
import { regenerateDocument } from "@/lib/services/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiUser(req);
    const { id } = await ctx.params;
    const result = await regenerateDocument(Number(id), user);
    return Response.json(result);
  } catch (err) {
    return apiError(err);
  }
}
