import crypto from "node:crypto";
import { audit, getDb, nowIso, parseJson, toNum, toStr } from "../db";
import type { SessionUser } from "../auth";
import { AppError } from "./documents";
import { getAssetByTag } from "./assets";

export type AstranetStatus = "new" | "extracted" | "matched" | "needs_review" | "generated" | "failed";

export type ExtractedTicket = {
  problem: string | null;
  deviceProblem: string | null;
  tagId: string | null;
  serial: string | null;
  referenceTicket: string | null;
  note: string | null;
  userHint: string | null;
  fsUpdateHint: string | null;
};

export type AstranetMessage = {
  id: number;
  externalMessageId: string | null;
  subject: string | null;
  sender: string | null;
  receivedAt: string | null;
  rawMessage: string;
  extractedData: ExtractedTicket | null;
  processingStatus: AstranetStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

function normalizeWhitespace(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function normalizeTagId(raw: string | null | undefined): { display: string | null; normalized: string | null } {
  if (!raw) return { display: null, normalized: null };
  const cleaned = raw.trim().replace(/^#+/, "").trim().toUpperCase();
  const m = cleaned.match(/[A-Z]{0,4}\d{4,}/);
  const normalized = m ? m[0] : cleaned.replace(/[^A-Z0-9]/g, "");
  if (!normalized) return { display: null, normalized: null };
  const display = raw.trim().startsWith("#") ? raw.trim() : normalized;
  return { display, normalized };
}

function cleanField(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  let v = value.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
  // remove internal instruction tails that may leak from copied content
  v = v.replace(/\s*-{2,}\s*ini\s+(?:diisi|trigernya).*/i, "").trim();
  v = v.replace(/\s*-{2,}\s*$/g, "").trim();
  if (!v) return null;
  return v;
}

function pickLabel(lines: string[], labels: string[]): string | null {
  const labelRe = labels.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const patterns = [
    new RegExp(`^\\s*(?:${labelRe})\\s*[:：]\\s*(.+)$`, "i"),
    new RegExp(`^\\s*(?:${labelRe})\\s*[:：]?\\s*$`, "i"),
  ];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m1 = line.match(patterns[0]);
    if (m1) return cleanField(m1[1]);
    if (patterns[1].test(line)) {
      for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
        const next = lines[j].trim();
        if (!next) continue;
        if (/^[A-Za-z /()]+[:：]/.test(next)) break;
        return cleanField(next);
      }
    }
  }
  return null;
}

function extractReferenceTicket(text: string): string | null {
  const labeled = text.match(/(?:Refer\s*Tiket\s*Problem|Refer\s*Tiket|No\.?\s*Tiket|Ticket\s*(?:No|Number|ID))\s*[:：]\s*([A-Z0-9._/-]+)/i);
  if (labeled) return cleanField(labeled[1]);
  // common long numeric ticket refs (keep leading zero)
  const candidates = Array.from(text.matchAll(/\b(\d{10,20})\b/g)).map((m) => m[1]);
  if (candidates.length === 1) return candidates[0];
  // prefer one near "refer/tiket"
  const near = text.match(/(?:refer|tiket|ticket)[^\n\d]{0,40}(\d{8,20})/i);
  if (near) return near[1];
  return candidates[0] || null;
}

function extractTagId(text: string): string | null {
  const labeled = text.match(/(?:Tag\s*ID|TagID|Asset\s*Tag)\s*[:：]?\s*(#?\s*[A-Z]{0,4}\d{4,})/i);
  if (labeled) return labeled[1].replace(/\s+/g, "");
  const hash = text.match(/#\s*([A-Z]{0,4}\d{4,})/i);
  if (hash) return `#${hash[1].toUpperCase()}`;
  const bare = text.match(/\b(IT\d{6,})\b/i);
  if (bare) return bare[1].toUpperCase();
  return null;
}

function extractProblem(text: string): string | null {
  // capture between "Problem" label and next known label
  const m = text.match(/Problem\s*[:：]\s*([\s\S]*?)(?=\n\s*(?:Device\s*Problem|Tag\s*ID|Serial|Refer\s*Tiket\s*Problem|User|FS\s*Update|Note)\s*[:：]|$)/i);
  if (m) return cleanField(m[1]);
  return null;
}

function extractNote(text: string): string | null {
  const m = text.match(/(?:^|\n)\s*Note\s*[:：]?\s*([\s\S]*?)$/i);
  if (m) return cleanField(m[1]);
  return null;
}

export function extractTicketFromMessage(rawMessage: string): ExtractedTicket {
  const text = normalizeWhitespace(rawMessage);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const problem = extractProblem(text) || pickLabel(lines, ["Problem", "Keluhan", "Issue"]);
  const deviceProblem = pickLabel(lines, ["Device Problem", "Device", "Tipe Device", "Model"]);
  const tagId = extractTagId(text);
  const serial = pickLabel(lines, ["Serial Number", "Serial No", "S/N", "Serial"]);
  const referenceTicket = extractReferenceTicket(text);
  const note = extractNote(text) || pickLabel(lines, ["Note", "Catatan"]);
  const userHint = pickLabel(lines, ["User"]);
  const fsUpdateHint = pickLabel(lines, ["FS Update", "FS", "Update"]);
  return {
    problem: problem || null,
    deviceProblem: deviceProblem || null,
    tagId: tagId || null,
    serial: serial || null,
    referenceTicket: referenceTicket || null,
    note: note || null,
    userHint: userHint || null,
    fsUpdateHint: fsUpdateHint || null,
  };
}

function messageHash(input: { externalMessageId?: string | null; rawMessage: string; subject?: string | null; sender?: string | null; receivedAt?: string | null }) {
  const base = input.externalMessageId?.trim()
    ? `ext:${input.externalMessageId.trim()}`
    : `msg:${normalizeWhitespace(input.rawMessage)}|${(input.subject || "").trim()}|${(input.sender || "").trim()}|${(input.receivedAt || "").trim()}`;
  return crypto.createHash("sha256").update(base).digest("hex");
}

function mapRow(row: Record<string, unknown>): AstranetMessage {
  return {
    id: toNum(row.id),
    externalMessageId: toStr(row.external_message_id),
    subject: toStr(row.subject),
    sender: toStr(row.sender),
    receivedAt: toStr(row.received_at),
    rawMessage: String(row.raw_message ?? ""),
    extractedData: parseJson<ExtractedTicket | null>(row.extracted_data, null),
    processingStatus: (toStr(row.processing_status) as AstranetStatus) || "new",
    errorMessage: toStr(row.error_message),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export function listAstranetMessages(opts: { q?: string; status?: string; limit?: number } = {}) {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.q) {
    where.push("(subject LIKE ? OR sender LIKE ? OR raw_message LIKE ? OR extracted_data LIKE ?)");
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  if (opts.status) {
    where.push("processing_status = ?");
    params.push(opts.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(opts.limit || 50, 1), 200);
  const rows = db
    .prepare(`SELECT * FROM astranet_messages ${whereSql} ORDER BY datetime(created_at) DESC, id DESC LIMIT ?`)
    .all(...params, limit);
  return rows.map(mapRow);
}

export function getAstranetMessage(id: number): AstranetMessage | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export type IngestInput = {
  externalMessageId?: string | null;
  subject?: string | null;
  sender?: string | null;
  receivedAt?: string | null;
  rawMessage: string;
};

export function ingestAstranetMessages(inputs: IngestInput[], user?: SessionUser | null) {
  const db = getDb();
  const result = { inserted: 0, duplicates: 0, failed: 0, items: [] as AstranetMessage[] };
  const insert = db.prepare(
    `INSERT INTO astranet_messages (external_message_id, subject, sender, received_at, message_hash, raw_message, processing_status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
  );
  const findByHash = db.prepare("SELECT * FROM astranet_messages WHERE message_hash = ?");
  const findByExt = db.prepare("SELECT * FROM astranet_messages WHERE external_message_id = ?");

  for (const input of inputs) {
    const rawMessage = normalizeWhitespace(input.rawMessage || "");
    if (!rawMessage) {
      result.failed++;
      continue;
    }
    const externalMessageId = cleanField(input.externalMessageId);
    const hash = messageHash({ ...input, externalMessageId, rawMessage });
    try {
      const existing = (externalMessageId ? findByExt.get(externalMessageId) : null) || findByHash.get(hash);
      if (existing) {
        result.duplicates++;
        result.items.push(mapRow(existing as Record<string, unknown>));
        continue;
      }
      const ts = nowIso();
      const ins = insert.run(externalMessageId, cleanField(input.subject), cleanField(input.sender), cleanField(input.receivedAt), hash, rawMessage, user?.id ?? null, ts, ts);
      const row = db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(toNum(ins.lastInsertRowid)) as Record<string, unknown>;
      result.inserted++;
      result.items.push(mapRow(row));
      audit(user ?? null, "astranet.message.ingest", "astranet_message", toNum(ins.lastInsertRowid), { externalMessageId, hash });
    } catch (err) {
      // unique constraint race -> treat as duplicate
      const msg = err instanceof Error ? err.message : String(err);
      if (/UNIQUE/i.test(msg)) {
        result.duplicates++;
        const existing = (externalMessageId ? findByExt.get(externalMessageId) : null) || findByHash.get(hash);
        if (existing) result.items.push(mapRow(existing as Record<string, unknown>));
      } else {
        result.failed++;
      }
    }
  }
  return result;
}

export function validateBridgeKey(provided: string | null | undefined): boolean {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'astranet_bridge_key'").get() as { value?: string } | undefined;
  const expected = (row?.value || "").trim();
  if (!expected) return false;
  if (!provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided.trim());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function ensureBridgeKey(): string {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'astranet_bridge_key'").get() as { value?: string } | undefined;
  const existing = (row?.value || "").trim();
  if (existing) return existing;
  const key = crypto.randomBytes(24).toString("hex");
  db.prepare("INSERT INTO settings (key, value) VALUES ('astranet_bridge_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key);
  return key;
}

export function matchAssetForTag(tagId: string | null | undefined) {
  const normalized = normalizeTagId(tagId);
  if (!normalized.normalized) {
    return { status: "invalid_tag" as const, normalized, asset: null, candidates: [] as ReturnType<typeof getAssetByTag>[] };
  }
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM assets WHERE UPPER(REPLACE(REPLACE(tag_id, '#', ''), ' ', '')) = ? LIMIT 5`)
    .all(normalized.normalized) as Record<string, unknown>[];
  if (rows.length === 0) {
    // fallback to existing lookup
    const single = getAssetByTag(normalized.normalized) || (normalized.display ? getAssetByTag(normalized.display) : null);
    if (single) return { status: "exact" as const, normalized, asset: single, candidates: [single] };
    return { status: "not_found" as const, normalized, asset: null, candidates: [] };
  }
  if (rows.length > 1) {
    return { status: "duplicate" as const, normalized, asset: null, candidates: rows.map((r) => getAssetByTag(String(r.tag_id || ""))!).filter(Boolean) };
  }
  const asset = getAssetByTag(String(rows[0].tag_id || normalized.normalized));
  return { status: "exact" as const, normalized, asset, candidates: asset ? [asset] : [] };
}

export function computeMessageStatus(extracted: ExtractedTicket): AstranetStatus {
  const missing = !extracted.referenceTicket || !extracted.problem || !extracted.tagId;
  if (missing) return "needs_review";
  const match = matchAssetForTag(extracted.tagId);
  if (match.status === "exact") return "matched";
  if (match.status === "not_found" || match.status === "duplicate" || match.status === "invalid_tag") return "needs_review";
  return "extracted";
}

export function extractAndStoreMessage(id: number, user?: SessionUser | null) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("Pesan inbox tidak ditemukan", 404, "not_found");
  const rawMessage = String(row.raw_message ?? "");
  try {
    const extracted = extractTicketFromMessage(rawMessage);
    const status = computeMessageStatus(extracted);
    db.prepare("UPDATE astranet_messages SET extracted_data = ?, processing_status = ?, error_message = NULL, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(extracted), status, nowIso(), id);
    audit(user ?? null, "astranet.message.extract", "astranet_message", id, { status, referenceTicket: extracted.referenceTicket, tagId: extracted.tagId });
    return { ...mapRow({ ...row, extracted_data: JSON.stringify(extracted), processing_status: status, error_message: null, updated_at: nowIso() }), extractedData: extracted, processingStatus: status };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengekstrak pesan";
    db.prepare("UPDATE astranet_messages SET processing_status = 'failed', error_message = ?, updated_at = ? WHERE id = ?")
      .run(message, nowIso(), id);
    throw err;
  }
}

export function setMessageStatus(id: number, status: AstranetStatus, errorMessage?: string | null) {
  const db = getDb();
  db.prepare("UPDATE astranet_messages SET processing_status = ?, error_message = ?, updated_at = ? WHERE id = ?")
    .run(status, errorMessage ?? null, nowIso(), id);
}

export function getBridgeKeyForDisplay(): string {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'astranet_bridge_key'").get() as { value?: string } | undefined;
  return (row?.value || "").trim();
}

export function rotateBridgeKey(user?: SessionUser | null): string {
  const db = getDb();
  const key = crypto.randomBytes(24).toString("hex");
  db.prepare("INSERT INTO settings (key, value) VALUES ('astranet_bridge_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key);
  audit(user ?? null, "astranet.bridge.rotate", "setting", "astranet_bridge_key");
  return key;
}
