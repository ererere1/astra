import { apiError, requireApiAdmin } from "@/lib/api";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireApiAdmin(req);
    const { id } = await ctx.params;
    const row = getDb().prepare("SELECT * FROM import_jobs WHERE id = ?").get(Number(id));
    if (!row) return Response.json({ error: "Job tidak ditemukan" }, { status: 404 });
    return Response.json({
      id: Number(row.id),
      filename: String(row.filename),
      status: String(row.status),
      totalRows: Number(row.total_rows || 0),
      processedRows: Number(row.processed_rows || 0),
      insertedRows: Number(row.inserted_rows || 0),
      updatedRows: Number(row.updated_rows || 0),
      skippedRows: Number(row.skipped_rows || 0),
      errorRows: Number(row.error_rows || 0),
      message: row.message ? String(row.message) : null,
      startedAt: row.started_at ? String(row.started_at) : null,
      finishedAt: row.finished_at ? String(row.finished_at) : null,
    });
  } catch (err) {
    return apiError(err);
  }
}
