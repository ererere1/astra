import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { userFromRequest } from "@/lib/api";
import { audit } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const user = userFromRequest(req);
  if (user) audit(user, "auth.logout", "user", user.id, { username: user.username });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
