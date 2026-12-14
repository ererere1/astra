import fs from "node:fs";
import path from "node:path";
import { getDb, projectRoot } from "./db";
import { hashPassword } from "./auth";
import slotsConfig from "./documents/slots.json";

type SlotSeed = {
  slot_key: string;
  label: string;
  kind: "signature" | "logo" | "letterhead";
  source: string;
  x: number;
  y: number;
  w: number;
  h: number;
  required: boolean;
};

type ManifestEntry = {
  file: string;
  role: string;
  label: string;
  width: number;
  height: number;
};

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".wdp": "image/vnd.ms-photo",
};

function ensureDir(p: string) {
  fs.mkdirSync(p, { recursive: true });
}

export function ensureSeed(): { seededUsers: boolean; seededSignatures: boolean; seededSlots: boolean } {
  const db = getDb();
  const result = { seededUsers: false, seededSignatures: false, seededSlots: false };

  const userCount = Number(db.prepare("SELECT COUNT(*) AS n FROM users").get()?.n ?? 0);
  if (userCount === 0) {
    const adminUser = process.env.ADMIN_USERNAME || "admin";
    const adminPass = process.env.ADMIN_PASSWORD || "Admin#12345";
    const operatorUser = process.env.OPERATOR_USERNAME || "operator";
    const operatorPass = process.env.OPERATOR_PASSWORD || "Operator#12345";
    const insert = db.prepare(
      "INSERT INTO users (username, password_hash, role, display_name) VALUES (?, ?, ?, ?)",
    );
    insert.run(adminUser, hashPassword(adminPass), "admin", process.env.ADMIN_NAME || "Administrator");
    insert.run(operatorUser, hashPassword(operatorPass), "operator", process.env.OPERATOR_NAME || "Operator");
    result.seededUsers = true;
  }

  const signatureCount = Number(db.prepare("SELECT COUNT(*) AS n FROM signatures").get()?.n ?? 0);
  const manifestPath = path.join(projectRoot(), "storage", "template_media", "manifest.json");
  const mediaDir = path.join(projectRoot(), "storage", "template_media");
  const signatureDir = path.join(projectRoot(), "storage", "signatures");
  ensureDir(signatureDir);

  if (signatureCount === 0 && fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as ManifestEntry[];
    const insert = db.prepare(
      `INSERT INTO signatures (name, file_path, signature_role, source_file, mime_type, width, height)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const entry of manifest) {
      if (!["signature", "logo", "letterhead"].includes(entry.role)) continue;
      const src = path.join(mediaDir, entry.file);
      if (!fs.existsSync(src)) continue;
      const dest = path.join(signatureDir, entry.file);
      if (!fs.existsSync(dest)) fs.copyFileSync(src, dest);
      const rel = path.relative(projectRoot(), dest).split(path.sep).join("/");
      insert.run(
        entry.label,
        rel,
        entry.role,
        entry.file,
        MIME[path.extname(entry.file).toLowerCase()] || "application/octet-stream",
        entry.width || null,
        entry.height || null,
      );
    }
    result.seededSignatures = true;
  }

  const slotCount = Number(db.prepare("SELECT COUNT(*) AS n FROM signature_slots").get()?.n ?? 0);
  if (slotCount === 0) {
    const findBySource = db.prepare("SELECT id FROM signatures WHERE source_file = ? LIMIT 1");
    const insert = db.prepare(
      `INSERT INTO signature_slots
       (template_key, slot_key, label, kind, x, y, w, h, signature_id, required, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const [templateKey, slots] of Object.entries(slotsConfig as Record<string, SlotSeed[]>)) {
      slots.forEach((slot, index) => {
        const row = findBySource.get(slot.source) as { id: number } | undefined;
        insert.run(
          templateKey,
          slot.slot_key,
          slot.label,
          slot.kind,
          slot.x,
          slot.y,
          slot.w,
          slot.h,
          row?.id ?? null,
          slot.required ? 1 : 0,
          index,
        );
      });
    }
    result.seededSlots = true;
  }

  const defaults: Record<string, string> = {
    app_name: "ASTRA Asset Delivery",
    company_name: "PT Astra International, Tbk.",
    default_location: "AIHO - Menara Astra",
  };
  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");
  for (const [key, value] of Object.entries(defaults)) insertSetting.run(key, value);

  return result;
}
