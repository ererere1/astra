import { apiError, requireApiAdmin } from "@/lib/api";
import { hashPassword } from "@/lib/auth";
import { audit, getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
    const db = getDb();
    const rows = db
      .prepare("SELECT id, username, role, display_name, active, created_at FROM users ORDER BY id")
      .all();
    return Response.json({ users: rows });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const admin = requireApiAdmin(req);
    const body = (await req.json().catch(() => ({}))) as {
      username?: string;
      password?: string;
      role?: string;
      name?: string;
    };
    const username = (body.username || "").trim();
    const password = body.password || "";
    const role = body.role === "admin" ? "admin" : "operator";
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
      return Response.json({ error: "Username 3-40 karakter (huruf/angka/._-)" }, { status: 400 });
    }
    if (password.length < 8) return Response.json({ error: "Password minimal 8 karakter" }, { status: 400 });
    const db = getDb();
    const exists = db.prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE").get(username);
    if (exists) return Response.json({ error: "Username sudah digunakan" }, { status: 409 });
    const res = db
      .prepare("INSERT INTO users (username, password_hash, role, display_name) VALUES (?, ?, ?, ?)")
      .run(username, hashPassword(password), role, (body.name || username).trim());
    audit(admin, "user.create", "user", Number(res.lastInsertRowid), { username, role });
    return Response.json({ id: Number(res.lastInsertRowid) }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
