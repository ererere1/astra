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
    if (!paths.html) return new Response("Not found", { status: 404 });
    const abs = path.isAbsolute(paths.html) ? paths.html : path.join(projectRoot(), paths.html);
    if (!fs.existsSync(abs)) return new Response("File HTML tidak ditemukan", { status: 404 });
    let html = fs.readFileSync(abs, "utf-8");
    const url = new URL(req.url);
    if (url.searchParams.get("print") === "1") {
      html = html.replace(
        "</body>",
        `<script>window.addEventListener('load',function(){setTimeout(function(){window.print();},250);});</script></body>`,
      );
    }
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return apiError(err);
  }
}
