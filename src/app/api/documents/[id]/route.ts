import { apiError, requireApiAdmin, requireApiUser } from "@/lib/api";
import { deleteDocument, getDocument } from "@/lib/services/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireApiUser(req);
    const { id } = await ctx.params;
    const doc = getDocument(Number(id));
    if (!doc) return Response.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });
    return Response.json(doc);
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiAdmin(req);
    const { id } = await ctx.params;
    deleteDocument(Number(id), user);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
