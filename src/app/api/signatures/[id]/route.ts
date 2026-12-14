import { apiError, requireApiAdmin } from "@/lib/api";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiAdmin(req);
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      role?: string;
      active?: boolean;
    };
    const db = getDb();
    const row = db.prepare("SELECT * FROM signatures WHERE id = ?").get(Number(id)) as Record<string, unknown> | undefined;
    if (!row) return Response.json({ error: "Tanda tangan tidak ditemukan" }, { status: 404 });
    const role = body.role && ["signature", "logo", "letterhead"].includes(body.role) ? body.role : String(row.signature_role);
    db.prepare("UPDATE signatures SET name = ?, signature_role = ?, active = ?, updated_at = datetime('now') WHERE id = ?").run(
      body.name?.trim() || String(row.name),
      role,
      body.active === undefined ? Number(row.active) : body.active ? 1 : 0,
      Number(id),
    );
    const { audit } = await import("@/lib/db");
    audit(user, "signature.update", "signature", id, body);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
