import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiUser } from "@/lib/api";
import { audit, projectRoot } from "@/lib/db";
import { getMonitoringTicket } from "@/lib/services/monitoring";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = requireApiUser(req);
    const { id } = await ctx.params;
    const item = getMonitoringTicket(Number(id));
    if (!item?.documentPdfPath) return new Response("Not found", { status: 404 });
    const abs = path.isAbsolute(item.documentPdfPath) ? item.documentPdfPath : path.join(projectRoot(), item.documentPdfPath);
    if (!fs.existsSync(abs)) return new Response("File PDF tidak ditemukan", { status: 404 });
    const data = fs.readFileSync(abs);
    const url = new URL(req.url);
    const download = url.searchParams.get("download") === "1";
    audit(user, "monitoring.download_pdf", "monitoring_ticket", item.id, { referenceTicket: item.referenceTicket, download });
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(data.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${path.basename(abs)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
