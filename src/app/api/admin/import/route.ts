import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiAdmin } from "@/lib/api";
import { audit, dbPath, getDb, projectRoot } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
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
    return Response.json({
      jobs,
      assets,
      workbook,
      workbookExists: fs.existsSync(workbookPath),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiAdmin(req);
    const contentType = req.headers.get("content-type") || "";
    let workbookPath = "";
    let label = "";
    let tempPath: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return Response.json({ error: "File workbook (.xlsx) wajib diunggah" }, { status: 400 });
      }
      if (file.size > 200 * 1024 * 1024) {
        return Response.json({ error: "Ukuran file melebihi 200 MB" }, { status: 400 });
      }
      const original = file.name || "upload.xlsx";
      label = original;
      if (!/\.xlsx$/i.test(original)) {
        return Response.json({ error: "Format file harus .xlsx" }, { status: 400 });
      }
      const dir = path.join(projectRoot(), "data", "uploads");
      fs.mkdirSync(dir, { recursive: true });
      const safe = `${Date.now()}-${original.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      tempPath = path.join(dir, safe);
      fs.writeFileSync(tempPath, Buffer.from(await file.arrayBuffer()));
      workbookPath = tempPath;
    } else {
      const workbook = process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
      workbookPath = path.isAbsolute(workbook) ? workbook : path.join(projectRoot(), workbook);
      label = path.basename(workbookPath);
      if (!fs.existsSync(workbookPath)) {
        return Response.json({ error: `Workbook sumber tidak ditemukan: ${workbookPath}` }, { status: 400 });
      }
    }

    const python = path.join(projectRoot(), ".venv", "bin", "python");
    if (!fs.existsSync(python)) {
      return Response.json({ error: "Python venv tidak ditemukan di .venv" }, { status: 500 });
    }

    const db = getDb();
    const res = db
      .prepare("INSERT INTO import_jobs (filename, status, created_by) VALUES (?, 'pending', ?)")
      .run(label, user.id);
    const jobId = Number(res.lastInsertRowid);
    audit(user, "import.start", "import_job", jobId, { file: label });

    const child = spawn(
      python,
      [
        path.join(projectRoot(), "scripts", "import_assets.py"),
        "--workbook",
        workbookPath,
        "--db",
        dbPath(),
        "--job-id",
        String(jobId),
      ],
      { detached: true, stdio: "ignore", cwd: projectRoot(), env: process.env },
    );
    child.on("error", (err) => {
      try {
        getDb()
          .prepare("UPDATE import_jobs SET status='failed', message=?, finished_at=datetime('now') WHERE id=?")
          .run(`Spawn error: ${err.message}`, jobId);
      } catch {
        // ignore
      }
    });
    child.unref();
    return Response.json({ jobId, filename: label }, { status: 202 });
  } catch (err) {
    return apiError(err);
  }
}
