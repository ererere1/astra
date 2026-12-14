import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiUser } from "@/lib/api";
import { documentFilePaths } from "@/lib/services/documents";
import { projectRoot } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireApiUser(req);
    const { id } = await ctx.params;
    const paths = documentFilePaths(Number(id));
    if (!paths.pdf) return new Response("Not found", { status: 404 });
    const abs = path.isAbsolute(paths.pdf) ? paths.pdf : path.join(projectRoot(), paths.pdf);
    if (!fs.existsSync(abs)) return new Response("File PDF tidak ditemukan", { status: 404 });
    const data = fs.readFileSync(abs);
    const url = new URL(req.url);
    const download = url.searchParams.get("download") === "1";
    const filename = `${path.basename(abs)}`;
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(data.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
