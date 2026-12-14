import fs from "node:fs";
import path from "node:path";
import { requireUser } from "@/lib/session";
import { dbPath, getDb, projectRoot } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { SettingsPanel } from "./panel";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const adminData = isAdmin
    ? (() => {
        const db = getDb();
        const settings: Record<string, string> = {};
        for (const row of db.prepare("SELECT key, value FROM settings").all()) {
          settings[String(row.key)] = String(row.value ?? "");
        }
        const users = db
          .prepare("SELECT id, username, role, display_name, active, created_at FROM users ORDER BY id")
          .all()
          .map((row) => ({
            id: Number(row.id),
            username: String(row.username),
            role: String(row.role) as "admin" | "operator",
            name: row.display_name ? String(row.display_name) : "",
            active: Number(row.active) === 1,
            createdAt: String(row.created_at),
          }));
        const workbook = process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
        const workbookPath = path.isAbsolute(workbook) ? workbook : path.join(projectRoot(), workbook);
        const environment = {
          database: dbPath(),
          databaseExists: fs.existsSync(dbPath()),
          workbook,
          workbookExists: fs.existsSync(workbookPath),
          chrome: process.env.CHROME_PATH || "google-chrome-stable",
          node: process.version,
          assets: Number(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n || 0),
          documents: Number(db.prepare("SELECT COUNT(*) AS n FROM documents").get()?.n || 0),
        };
        return { settings, users, environment };
      })()
    : null;

  return (
    <>
      <PageHeader
        title={isAdmin ? "Pengaturan" : "Akun Saya"}
        description={
          isAdmin
            ? "Konfigurasi aplikasi, keamanan akun, dan informasi lingkungan sistem."
            : "Perbarui password akun Anda."
        }
      />
      <SettingsPanel
        role={user.role}
        currentUser={{ id: user.id, username: user.username, name: user.name }}
        initialSettings={adminData?.settings ?? {}}
        initialUsers={adminData?.users ?? []}
        environment={adminData?.environment ?? null}
      />
    </>
  );
}
