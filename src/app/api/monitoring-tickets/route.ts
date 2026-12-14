import { apiError, requireApiUser } from "@/lib/api";
import { createMonitoringDocument, listMonitoringTickets } from "@/lib/services/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  try {
    requireApiUser(req);
    const url = new URL(req.url);
    const q = url.searchParams.get("q") || undefined;
    const limit = Number(url.searchParams.get("limit") || "50");
    return Response.json({ items: listMonitoringTickets({ q, limit }) });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiUser(req);
    const body = await req.json().catch(() => ({}));
    const result = createMonitoringDocument(body, user);
    return Response.json(result, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
