import { apiError, requireApiAdmin } from "@/lib/api";
import { getDb, toNum, toStr } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim();
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") || "200")));
    const db = getDb();
    const rows = q
      ? db
          .prepare(
            "SELECT * FROM audit_log WHERE action LIKE ? OR username LIKE ? OR entity_type LIKE ? ORDER BY id DESC LIMIT ?",
          )
          .all(`%${q}%`, `%${q}%`, `%${q}%`, limit)
      : db.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?").all(limit);
    return Response.json({
      items: rows.map((r) => ({
        id: toNum(r.id),
        userId: r.user_id === null ? null : toNum(r.user_id),
        username: toStr(r.username),
        action: String(r.action),
        entityType: toStr(r.entity_type),
        entityId: toStr(r.entity_id),
        details: toStr(r.details),
        createdAt: String(r.created_at),
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}
