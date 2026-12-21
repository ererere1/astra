import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

type GlobalWithDb = typeof globalThis & { __astraDb?: DatabaseSync };
const globalWithDb = globalThis as GlobalWithDb;

export function projectRoot(): string {
  return process.env.PROJECT_ROOT || process.cwd();
}

export function dataDir(): string {
  return path.join(projectRoot(), "data");
}

export function dbPath(): string {
  const p = process.env.DATABASE_PATH || "data/astra.db";
  return path.isAbsolute(p) ? p : path.join(projectRoot(), p);
}

function schemaSql(): string {
  const candidates = [
    path.join(projectRoot(), "src", "lib", "schema.sql"),
    path.join(__dirname, "schema.sql"),
    path.join(process.cwd(), "src", "lib", "schema.sql"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return fs.readFileSync(candidate, "utf-8");
  }
  throw new Error("schema.sql not found");
}

export function getDb(): DatabaseSync {
  if (globalWithDb.__astraDb) return globalWithDb.__astraDb;
  fs.mkdirSync(dataDir(), { recursive: true });
  const db = new DatabaseSync(dbPath());
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 10000");
  db.exec("PRAGMA foreign_keys = ON");
  const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'astranet_messages'").get();
  if (tableExists) {
    const columns = new Set(db.prepare("PRAGMA table_info(astranet_messages)").all().map((row: any) => String(row.name)));
    const additions: Record<string, string> = {
      detail_data: "TEXT",
      inbox_meta: "TEXT",
      request_type: "TEXT",
      requester: "TEXT",
      ticket_number: "TEXT",
      ticket_date: "TEXT",
      step_status: "TEXT",
    };
    for (const [name, type] of Object.entries(additions)) {
      if (!columns.has(name)) db.exec(`ALTER TABLE astranet_messages ADD COLUMN ${name} ${type}`);
    }
  }
  db.exec(schemaSql());
  globalWithDb.__astraDb = db;
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function toStr(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return String(v);
}

export function toNum(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

export function parseJson<T>(v: unknown, fallback: T): T {
  if (typeof v !== "string" || !v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export function audit(
  user: { id: number | null; username: string | null } | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: unknown,
) {
  try {
    const db = getDb();
    db.prepare(
      "INSERT INTO audit_log (user_id, username, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      user?.id ?? null,
      user?.username ?? null,
      action,
      entityType,
      entityId === null ? null : String(entityId),
      details === undefined ? null : JSON.stringify(details),
    );
  } catch {
    // never let audit logging break a request
  }
}
