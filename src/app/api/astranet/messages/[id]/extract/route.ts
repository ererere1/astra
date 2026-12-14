import { apiError, requireApiUser } from "@/lib/api";
import { extractAndStoreMessage } from "@/lib/services/astranet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiUser(req);
    const { id } = await ctx.params;
    const item = extractAndStoreMessage(Number(id), user);
    return Response.json({ item });
  } catch (err) {
    return apiError(err);
  }
}
