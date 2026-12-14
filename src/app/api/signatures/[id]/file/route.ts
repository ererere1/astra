import fs from "node:fs";
import { apiError, requireApiAdmin } from "@/lib/api";
import { signatureFile } from "@/lib/services/signatures";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireApiAdmin(req);
    const { id } = await ctx.params;
    const file = signatureFile(Number(id));
    if (!file) return new Response("Not found", { status: 404 });
    const data = fs.readFileSync(file.abs);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": file.mime,
        "Content-Length": String(data.length),
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
