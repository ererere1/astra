import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { SESSION_COOKIE, verifySession, type SessionUser } from "./auth";

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const session = verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const row = await getDbUser(session);
  if (!row) return null;
  return {
    ...session,
    username: String(row.username),
    role: row.role === "admin" ? "admin" : "operator",
    name: String(row.display_name || row.username),
  };
}

export async function getDbUser(user: SessionUser) {
  const db = getDb();
  const row = db
    .prepare("SELECT id, username, role, display_name, active FROM users WHERE id = ?")
    .get(user.id) as Record<string, unknown> | undefined;
  if (!row || Number(row.active) !== 1) return null;
  return row;
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}
