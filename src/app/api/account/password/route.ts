import { apiError, requireApiUser } from "@/lib/api";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { audit, getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const user = requireApiUser(req);
    const body = (await req.json().catch(() => ({}))) as { current?: string; next?: string };
    const current = body.current || "";
    const next = body.next || "";
    if (next.length < 8) return Response.json({ error: "Password baru minimal 8 karakter" }, { status: 400 });
    const db = getDb();
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string } | undefined;
    if (!row || !verifyPassword(current, row.password_hash)) {
      return Response.json({ error: "Password saat ini salah" }, { status: 400 });
    }
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      hashPassword(next),
      user.id,
    );
    audit(user, "account.password", "user", user.id, {});
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
