import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiAdmin } from "@/lib/api";
import { audit, dbPath, getDb, projectRoot } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["app_name", "company_name", "default_location"]);

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
    const db = getDb();
    const rows = db.prepare("SELECT key, value FROM settings").all();
    const settings: Record<string, string> = {};
    for (const row of rows) settings[String(row.key)] = String(row.value ?? "");
    const users = Number(db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n ?? 0);
    const assets = Number(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n ?? 0);
    const documents = Number(db.prepare("SELECT COUNT(*) AS n FROM documents").get()?.n ?? 0);
    const workbook = process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
    const workbookPath = path.isAbsolute(workbook) ? workbook : path.join(projectRoot(), workbook);
    return Response.json({
      settings,
      environment: {
        database: dbPath(),
        databaseExists: fs.existsSync(dbPath()),
        workbook,
        workbookExists: fs.existsSync(workbookPath),
        chrome: process.env.CHROME_PATH || "google-chrome-stable",
        node: process.version,
        users,
        assets,
        documents,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const user = requireApiAdmin(req);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const db = getDb();
    const stmt = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    for (const [key, value] of Object.entries(body)) {
      if (!ALLOWED.has(key)) continue;
      stmt.run(key, String(value ?? ""));
    }
    audit(user, "settings.update", "settings", null, body);
    return Response.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
