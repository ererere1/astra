import fs from "node:fs";
import path from "node:path";
import { requireAdmin } from "@/lib/session";
import { getDb, projectRoot } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { ImportManager } from "./manager";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requireAdmin();
  const db = getDb();
  const jobs = db
    .prepare("SELECT * FROM import_jobs ORDER BY id DESC LIMIT 15")
    .all()
    .map((row) => ({
      id: Number(row.id),
      filename: String(row.filename),
      status: String(row.status),
      totalRows: Number(row.total_rows || 0),
      processedRows: Number(row.processed_rows || 0),
      insertedRows: Number(row.inserted_rows || 0),
      updatedRows: Number(row.updated_rows || 0),
      errorRows: Number(row.error_rows || 0),
      message: row.message ? String(row.message) : null,
      startedAt: row.started_at ? String(row.started_at) : null,
      finishedAt: row.finished_at ? String(row.finished_at) : null,
      createdAt: String(row.created_at),
    }));
  const assets = Number(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n || 0);
  const workbook = process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
  const workbookPath = path.isAbsolute(workbook) ? workbook : path.join(projectRoot(), workbook);
  return (
    <>
      <PageHeader
        title="Import Data Aset"
        description="Perbarui database aset dari workbook sumber. Data lama tidak dihapus agar dokumen historis tetap valid."
      />
      <ImportManager
        initial={{ jobs, assets, workbook, workbookExists: fs.existsSync(workbookPath) }}
      />
    </>
  );
}
