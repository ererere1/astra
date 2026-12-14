import { apiError, requireApiAdmin, requireApiUser } from "@/lib/api";
import { deleteMonitoringTicket, getMonitoringTicket } from "@/lib/services/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireApiUser(req);
    const { id } = await ctx.params;
    const item = getMonitoringTicket(Number(id));
    if (!item) return Response.json({ error: "Dokumen monitoring tidak ditemukan" }, { status: 404 });
    return Response.json({ item });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiAdmin(req);
    const { id } = await ctx.params;
    deleteMonitoringTicket(Number(id), user);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
