import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession, type SessionUser } from "./auth";
import { getDb } from "./db";
import { AppError } from "./services/documents";

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(message: string, status = 400, code = "bad_request", extra?: unknown) {
  return NextResponse.json({ error: message, code, ...(extra ? { details: extra } : {}) }, { status });
}

export function userFromRequest(req: Request): SessionUser | null {
  const cookie = req.headers.get("cookie") || "";
  const match = cookie.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  const token = decodeURIComponent(match.slice(SESSION_COOKIE.length + 1));
  return verifySession(token);
}

export function requireApiUser(req: Request): SessionUser {
  const session = userFromRequest(req);
  if (!session) throw new AppError("Sesi tidak valid. Silakan login kembali.", 401, "unauthorized");
  const row = getDb()
    .prepare("SELECT id, username, role, display_name, active FROM users WHERE id = ?")
    .get(session.id) as Record<string, unknown> | undefined;
  if (!row || Number(row.active) !== 1) {
    throw new AppError("Sesi tidak valid. Silakan login kembali.", 401, "unauthorized");
  }
  return {
    ...session,
    username: String(row.username),
    role: row.role === "admin" ? "admin" : "operator",
    name: String(row.display_name || row.username),
  };
}

export function requireApiAdmin(req: Request): SessionUser {
  const user = requireApiUser(req);
  if (user.role !== "admin") throw new AppError("Akses ditolak. Hanya administrator.", 403, "forbidden");
  return user;
}

export function apiError(err: unknown) {
  if (err instanceof AppError) {
    return fail(err.message, err.status, err.code, err.extra);
  }
  console.error(err);
  const message = err instanceof Error ? err.message : "Terjadi kesalahan pada server";
  return fail(message, 500, "internal_error");
}
