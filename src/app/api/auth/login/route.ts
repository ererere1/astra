import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionMaxAge, signSession, verifyPassword } from "@/lib/auth";
import { getDb, audit } from "@/lib/db";
import { apiError, fail } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { username?: string; password?: string };
    const username = (body.username || "").trim();
    const password = body.password || "";
    if (!username || !password) return fail("Username dan password wajib diisi", 400);
    const db = getDb();
    const row = db
      .prepare("SELECT id, username, password_hash, role, display_name, active FROM users WHERE username = ? COLLATE NOCASE")
      .get(username) as Record<string, unknown> | undefined;
    if (!row || Number(row.active) !== 1 || !verifyPassword(password, String(row.password_hash))) {
      return fail("Username atau password salah", 401, "invalid_credentials");
    }
    const user = {
      id: Number(row.id),
      username: String(row.username),
      role: String(row.role) as "admin" | "operator",
      name: String(row.display_name || row.username),
    };
    const token = signSession(user);
    audit(user, "auth.login", "user", user.id, { username: user.username });
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "1",
      maxAge: sessionMaxAge(),
    });
    return res;
  } catch (err) {
    return apiError(err);
  }
}
