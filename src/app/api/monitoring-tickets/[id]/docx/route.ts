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
    if (!item?.documentDocxPath) return new Response("Not found", { status: 404 });
    const abs = path.isAbsolute(item.documentDocxPath) ? item.documentDocxPath : path.join(projectRoot(), item.documentDocxPath);
    if (!fs.existsSync(abs)) return new Response("File DOCX tidak ditemukan", { status: 404 });
    const data = fs.readFileSync(abs);
    audit(user, "monitoring.download_docx", "monitoring_ticket", item.id, { referenceTicket: item.referenceTicket });
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Length": String(data.length),
        "Content-Disposition": `attachment; filename="${path.basename(abs)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
