import { apiError, requireApiAdmin } from "@/lib/api";
import { hashPassword } from "@/lib/auth";
import { audit, getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const admin = requireApiAdmin(req);
    const { id } = await ctx.params;
    const userId = Number(id);
    const body = (await req.json().catch(() => ({}))) as {
      password?: string;
      role?: string;
      active?: boolean;
      name?: string;
    };
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as Record<string, unknown> | undefined;
    if (!row) return Response.json({ error: "Pengguna tidak ditemukan" }, { status: 404 });
    if (body.password && body.password.length < 8) {
      return Response.json({ error: "Password minimal 8 karakter" }, { status: 400 });
    }
    const currentRole = String(row.role);
    const currentActive = Number(row.active) === 1;
    const nextRole = body.role === "admin" || body.role === "operator" ? body.role : currentRole;
    const nextActive = body.active === undefined ? currentActive : Boolean(body.active);
    if (currentRole === "admin" && currentActive && (nextRole !== "admin" || !nextActive)) {
      const otherAdmins = Number(
        db
          .prepare("SELECT COUNT(*) AS n FROM users WHERE id <> ? AND role = 'admin' AND active = 1")
          .get(userId)?.n ?? 0,
      );
      if (otherAdmins === 0) {
        return Response.json(
          { error: "Tidak dapat menonaktifkan atau menurunkan role administrator aktif terakhir" },
          { status: 400 },
        );
      }
    }
    if (body.password) {
      db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
        hashPassword(body.password),
        userId,
      );
    }
    if (body.role === "admin" || body.role === "operator") {
      db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(body.role, userId);
    }
    if (body.active !== undefined) {
      if (userId === admin.id && body.active === false) {
        return Response.json({ error: "Tidak dapat menonaktifkan akun sendiri" }, { status: 400 });
      }
      db.prepare("UPDATE users SET active = ?, updated_at = datetime('now') WHERE id = ?").run(
        body.active ? 1 : 0,
        userId,
      );
    }
    if (body.name !== undefined) {
      db.prepare("UPDATE users SET display_name = ?, updated_at = datetime('now') WHERE id = ?").run(
        body.name.trim() || String(row.username),
        userId,
      );
    }
    audit(admin, "user.update", "user", userId, { ...body, password: body.password ? "***" : undefined });
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
