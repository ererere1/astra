import crypto from "node:crypto";
import { audit, getDb, nowIso, parseJson, toNum, toStr } from "../db";
import type { SessionUser } from "../auth";
import { AppError } from "./documents";
import { getAssetByTag } from "./assets";

export type AstranetStatus = "new" | "extracted" | "matched" | "needs_review" | "generated" | "failed";

export type AstranetTicketDetail = {
  title?: string | null;
  sourceUrl?: string | null;
  sections?: Record<string, Record<string, string>>;
  extras?: string[];
  rawText?: string | null;
  problemDescription?: string | null;
  ticketNumber?: string | null;
  tagId?: string | null;
  tagCandidates?: string[];
  tagSelectionRequired?: boolean;
  assetInformation?: Record<string, string>;
  note?: string | null;
  missing?: string[];
  extractionStatus?: string | null;
  scrolled?: boolean;
  scrollRestored?: boolean;
};

export type AstranetInboxMeta = {
  ticketNumber?: string | null;
  requestType?: string | null;
  requester?: string | null;
  ticketDate?: string | null;
  stepStatus?: string | null;
};

export type ExtractedTicket = {
  problem: string | null;
  deviceProblem: string | null;
  tagId: string | null;
  tagCandidates: string[];
  tagSelectionRequired: boolean;
  serial: string | null;
  referenceTicket: string | null;
  note: string | null;
  userHint: string | null;
  fsUpdateHint: string | null;
  requestType: string | null;
  requester: string | null;
  ticketDate: string | null;
  stepStatus: string | null;
  assetMatchStatus: string | null;
  extractionStatus: string | null;
  detail: AstranetTicketDetail | null;
};

export type AstranetMessage = {
  id: number;
  externalMessageId: string | null;
  subject: string | null;
  sender: string | null;
  receivedAt: string | null;
  rawMessage: string;
  detailData: AstranetTicketDetail | null;
  inboxMeta: AstranetInboxMeta | null;
  requestType: string | null;
  requester: string | null;
  ticketNumber: string | null;
  ticketDate: string | null;
  stepStatus: string | null;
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
  const m = cleaned.match(/[A-Z]{1,5}\d{6,}/) || cleaned.match(/[A-Z]{0,4}\d{4,}/);
  const normalized = m ? m[0] : cleaned.replace(/[^A-Z0-9]/g, "");
  if (!normalized) return { display: null, normalized: null };
  const display = raw.trim().startsWith("#") ? raw.trim() : normalized;
  return { display, normalized };
}

function cleanField(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  let v = value.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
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
  const candidates = Array.from(text.matchAll(/\b(\d{10,20})\b/g)).map((m) => m[1]);
  if (candidates.length === 1) return candidates[0];
  const near = text.match(/(?:refer|tiket|ticket)[^\n\d]{0,40}(\d{8,20})/i);
  if (near) return near[1];
  return candidates[0] || null;
}

export function findTagCandidatesFromProblem(text: string | null | undefined): string[] {
  if (!text) return [];
  const found = Array.from(text.matchAll(/(?:#\s*)?\b([A-Z]{1,5}\d{6,})\b/gi)).map((m) => m[1].toUpperCase());
  return Array.from(new Set(found));
}

function extractTagIdLegacy(text: string): string | null {
  const labeled = text.match(/(?:Tag\s*ID|TagID|Asset\s*Tag)\s*[:：]?\s*(#?\s*[A-Z]{0,4}\d{4,})/i);
  if (labeled) return normalizeTagId(labeled[1]).normalized;
  const hash = text.match(/#\s*([A-Z]{0,4}\d{4,})/i);
  if (hash) return normalizeTagId(hash[1]).normalized;
  const bare = text.match(/\b(IT\d{6,})\b/i);
  if (bare) return normalizeTagId(bare[1]).normalized;
  return null;
}

function extractProblem(text: string): string | null {
  const m = text.match(/Problem\s*[:：]\s*([\s\S]*?)(?=\n\s*(?:Device\s*Problem|Tag\s*ID|Serial|Refer\s*Tiket\s*Problem|User|FS\s*Update|Note)\s*[:：]|$)/i);
  if (m) return cleanField(m[1]);
  return null;
}

function extractNote(text: string): string | null {
  const m = text.match(/(?:^|\n)\s*Note\s*[:：]?\s*([\s\S]*?)$/i);
  if (m) return cleanField(m[1]);
  return null;
}

function emptyExtracted(): ExtractedTicket {
  return {
    problem: null,
    deviceProblem: null,
    tagId: null,
    tagCandidates: [],
    tagSelectionRequired: false,
    serial: null,
    referenceTicket: null,
    note: null,
    userHint: null,
    fsUpdateHint: null,
    requestType: null,
    requester: null,
    ticketDate: null,
    stepStatus: null,
    assetMatchStatus: null,
    extractionStatus: null,
    detail: null,
  };
}

export function extractTicketFromMessage(rawMessage: string): ExtractedTicket {
  const text = normalizeWhitespace(rawMessage);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const problem = extractProblem(text) || pickLabel(lines, ["Problem", "Keluhan", "Issue"]);
  const deviceProblem = pickLabel(lines, ["Device Problem", "Device", "Tipe Device", "Model"]);
  const tagId = extractTagIdLegacy(text);
  const serial = pickLabel(lines, ["Serial Number", "Serial No", "S/N", "Serial"]);
  const referenceTicket = extractReferenceTicket(text);
  const note = extractNote(text) || pickLabel(lines, ["Note", "Catatan"]);
  const userHint = pickLabel(lines, ["User"]);
  const fsUpdateHint = pickLabel(lines, ["FS Update", "FS", "Update"]);
  return {
    ...emptyExtracted(),
    problem: problem || null,
    deviceProblem: deviceProblem || null,
    tagId,
    tagCandidates: tagId ? [tagId] : [],
    serial,
    referenceTicket: referenceTicket || null,
    note: note || null,
    userHint: userHint || null,
    fsUpdateHint: fsUpdateHint || null,
  };
}

function sectionValue(section: Record<string, string> | undefined, labels: string[]): string | null {
  if (!section) return null;
  const entries = Object.entries(section);
  for (const label of labels) {
    const target = label.toLowerCase().replace(/[^a-z0-9]/g, "");
    const found = entries.find(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, "") === target);
    if (found) return cleanField(found[1]);
  }
  return null;
}

function firstNonEmpty(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const cleaned = cleanField(value);
    if (cleaned) return cleaned;
  }
  return null;
}

function assetMatchLabel(status: string): string {
  if (status === "exact") return "exact_match";
  if (status === "duplicate") return "multiple_matches";
  return status;
}

export function buildExtractedFromDetail(detail: AstranetTicketDetail, meta: AstranetInboxMeta = {}): ExtractedTicket {
  const sections = detail.sections || {};
  const general = sections.generalInformation || {};
  const contact = sections.contactInformation || {};
  const asset = sections.assetInformation || {};
  const problem = sections.problemInformation || {};
  const additional = sections.additionalInformation || {};
  const problemDescription = firstNonEmpty(detail.problemDescription, sectionValue(problem, ["Problem Description"]));
  const ticketNumber = firstNonEmpty(sectionValue(general, ["Ticket Number"]), detail.ticketNumber, meta.ticketNumber);
  const candidates = findTagCandidatesFromProblem(problemDescription);
  const tagId = candidates.length === 1 ? candidates[0] : null;
  const match = matchAssetForTag(tagId);
  const matchedSerial = match.status === "exact"
    ? firstNonEmpty(match.asset?.full_serial_number, match.asset?.serial_number)
    : null;
  const deviceProblem = firstNonEmpty(
    sectionValue(asset, ["Device Problem", "Device Type", "Model", "Asset Description"]),
    detail.assetInformation ? sectionValue(detail.assetInformation, ["Device Problem", "Device Type", "Model", "Asset Description"]) : null,
    match.asset?.asset_description,
  );
  const note = firstNonEmpty(
    detail.note,
    sectionValue(additional, ["Note", "Notes", "Catatan", "Additional Information", "Additional Info", "Remark", "Remarks"]),
  );
  const missing: string[] = [];
  if (!problemDescription) missing.push("Problem Description");
  if (!ticketNumber) missing.push("Ticket Number");
  if (!tagId) missing.push(candidates.length > 1 ? "Tag ID Pilihan" : "Tag ID");
  if (!matchedSerial) missing.push("Serial Number");
  const userHint = firstNonEmpty(sectionValue(general, ["Applicant Name"]), sectionValue(contact, ["Contact Name", "Contact Person", "Contact"]), meta.requester);

  return {
    ...emptyExtracted(),
    problem: problemDescription,
    deviceProblem,
    tagId,
    tagCandidates: candidates,
    tagSelectionRequired: candidates.length > 1,
    serial: matchedSerial,
    referenceTicket: ticketNumber,
    note,
    userHint,
    fsUpdateHint: null,
    requestType: firstNonEmpty(meta.requestType, sectionValue(general, ["Ticket Source"])),
    requester: firstNonEmpty(meta.requester, sectionValue(general, ["Applicant Name"]), sectionValue(contact, ["Contact Name", "Contact Person", "Contact"])),
    ticketDate: firstNonEmpty(meta.ticketDate, sectionValue(general, ["Ticket Date"])),
    stepStatus: firstNonEmpty(meta.stepStatus),
    assetMatchStatus: assetMatchLabel(match.status),
    extractionStatus: missing.length ? "needs_review" : "completed",
    detail,
  };
}

function mergeExtracted(previous: ExtractedTicket | null, incoming: ExtractedTicket): ExtractedTicket {
  if (!previous) return incoming;
  const merged: ExtractedTicket = { ...previous };
  const overwrite = new Set(["assetMatchStatus", "extractionStatus", "detail", "tagCandidates", "tagSelectionRequired", "problem", "referenceTicket"]);
  for (const key of Object.keys(incoming) as Array<keyof ExtractedTicket>) {
    const value = incoming[key];
    const empty = value === null || value === "" || (Array.isArray(value) && value.length === 0);
    const currentEmpty = merged[key] === null || merged[key] === "" || (Array.isArray(merged[key]) && (merged[key] as unknown[]).length === 0);
    if (!empty || currentEmpty || overwrite.has(key)) (merged as any)[key] = value;
  }
  return merged;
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
    detailData: parseJson<AstranetTicketDetail | null>(row.detail_data, null),
    inboxMeta: parseJson<AstranetInboxMeta | null>(row.inbox_meta, null),
    requestType: toStr(row.request_type),
    requester: toStr(row.requester),
    ticketNumber: toStr(row.ticket_number),
    ticketDate: toStr(row.ticket_date),
    stepStatus: toStr(row.step_status),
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
    where.push("(subject LIKE ? OR sender LIKE ? OR raw_message LIKE ? OR extracted_data LIKE ? OR ticket_number LIKE ?)");
    const like = `%${opts.q}%`;
    params.push(like, like, like, like, like);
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

export function getAstranetMessageByTicketNumber(ticketNumber: string): AstranetMessage | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM astranet_messages WHERE ticket_number = ? OR external_message_id = ? ORDER BY id DESC LIMIT 1")
    .get(ticketNumber, `astranet-ticket-${ticketNumber}`) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export type IngestInput = {
  externalMessageId?: string | null;
  subject?: string | null;
  sender?: string | null;
  receivedAt?: string | null;
  rawMessage: string;
  detail?: AstranetTicketDetail | null;
  inboxMeta?: AstranetInboxMeta | null;
};

function deriveTicketNumber(input: IngestInput, rawMessage: string): string | null {
  return firstNonEmpty(
    input.inboxMeta?.ticketNumber,
    input.detail?.ticketNumber,
    input.detail?.sections?.generalInformation?.["Ticket Number"],
    extractReferenceTicket(rawMessage),
    rawMessage.match(/\b\d{10,20}\b/)?.[0],
  );
}

export function ingestAstranetMessages(inputs: IngestInput[], user?: SessionUser | null) {
  const db = getDb();
  const result = { inserted: 0, updated: 0, duplicates: 0, failed: 0, items: [] as AstranetMessage[] };
  const insert = db.prepare(
    `INSERT INTO astranet_messages
      (external_message_id, subject, sender, received_at, message_hash, raw_message, detail_data, inbox_meta, request_type, requester, ticket_number, ticket_date, step_status, extracted_data, processing_status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const update = db.prepare(
    `UPDATE astranet_messages SET
      subject = COALESCE(?, subject),
      sender = COALESCE(?, sender),
      received_at = COALESCE(?, received_at),
      message_hash = ?,
      raw_message = COALESCE(?, raw_message),
      detail_data = COALESCE(?, detail_data),
      inbox_meta = COALESCE(?, inbox_meta),
      request_type = COALESCE(?, request_type),
      requester = COALESCE(?, requester),
      ticket_number = COALESCE(?, ticket_number),
      ticket_date = COALESCE(?, ticket_date),
      step_status = COALESCE(?, step_status),
      extracted_data = ?,
      processing_status = ?,
      error_message = NULL,
      updated_at = ?
     WHERE id = ?`,
  );
  const findByHash = db.prepare("SELECT * FROM astranet_messages WHERE message_hash = ?");
  const findByExt = db.prepare("SELECT * FROM astranet_messages WHERE external_message_id = ?");
  const findByTicket = db.prepare("SELECT * FROM astranet_messages WHERE ticket_number = ? ORDER BY id DESC LIMIT 1");

  for (const input of inputs) {
    const rawMessage = normalizeWhitespace(input.rawMessage || "");
    if (!rawMessage) {
      result.failed++;
      continue;
    }
    const ticketNumber = deriveTicketNumber(input, rawMessage);
    const externalMessageId = cleanField(input.externalMessageId) || (ticketNumber ? `astranet-ticket-${ticketNumber}` : null);
    const hash = messageHash({ ...input, externalMessageId, rawMessage });
    try {
      const existing = (externalMessageId ? findByExt.get(externalMessageId) : null)
        || (ticketNumber ? findByTicket.get(ticketNumber) : null)
        || findByHash.get(hash);
      const extracted = input.detail
        ? buildExtractedFromDetail(input.detail, input.inboxMeta || {})
        : extractTicketFromMessage(rawMessage);
      const ts = nowIso();
      if (existing) {
        const current = mapRow(existing as Record<string, unknown>);
        const merged = mergeExtracted(current.extractedData, extracted);
        const status = current.processingStatus === "generated" ? "generated" : computeMessageStatus(merged);
        update.run(
          cleanField(input.subject), cleanField(input.sender), cleanField(input.receivedAt), hash, rawMessage,
          input.detail ? JSON.stringify(input.detail) : null,
          input.inboxMeta ? JSON.stringify(input.inboxMeta) : null,
          firstNonEmpty(input.inboxMeta?.requestType), firstNonEmpty(input.inboxMeta?.requester, input.sender),
          ticketNumber, firstNonEmpty(input.inboxMeta?.ticketDate, input.receivedAt), firstNonEmpty(input.inboxMeta?.stepStatus),
          JSON.stringify(merged), status, ts, current.id,
        );
        if (input.detail && current.processingStatus === "generated") setMessageStatus(current.id, "generated", null);
        result.updated++;
        result.items.push(mapRow(db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(current.id) as Record<string, unknown>));
        audit(user ?? null, "astranet.message.update", "astranet_message", current.id, { externalMessageId, ticketNumber, status });
        continue;
      }
      const status = computeMessageStatus(extracted);
      const ins = insert.run(
        externalMessageId, cleanField(input.subject), cleanField(input.sender), cleanField(input.receivedAt), hash, rawMessage,
        input.detail ? JSON.stringify(input.detail) : null,
        input.inboxMeta ? JSON.stringify(input.inboxMeta) : null,
        firstNonEmpty(input.inboxMeta?.requestType), firstNonEmpty(input.inboxMeta?.requester, input.sender),
        ticketNumber, firstNonEmpty(input.inboxMeta?.ticketDate, input.receivedAt), firstNonEmpty(input.inboxMeta?.stepStatus),
        JSON.stringify(extracted), status, user?.id ?? null, ts, ts,
      );
      const row = db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(toNum(ins.lastInsertRowid)) as Record<string, unknown>;
      result.inserted++;
      result.items.push(mapRow(row));
      audit(user ?? null, "astranet.message.ingest", "astranet_message", toNum(ins.lastInsertRowid), { externalMessageId, ticketNumber, hash });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/UNIQUE/i.test(msg)) {
        result.duplicates++;
        const existing = (externalMessageId ? findByExt.get(externalMessageId) : null)
          || (ticketNumber ? findByTicket.get(ticketNumber) : null)
          || findByHash.get(hash);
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
  if (extracted.extractionStatus === "failed") return "failed";
  if (extracted.extractionStatus === "needs_review") return "needs_review";
  const missing = !extracted.referenceTicket || !extracted.problem || !extracted.tagId || !extracted.serial;
  if (missing) return "needs_review";
  const match = matchAssetForTag(extracted.tagId);
  if (match.status === "exact") return "matched";
  return "needs_review";
}

export function extractAndStoreMessage(id: number, user?: SessionUser | null) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM astranet_messages WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("Pesan inbox tidak ditemukan", 404, "not_found");
  const rawMessage = String(row.raw_message ?? "");
  try {
    const current = mapRow(row);
    const detail = parseJson<AstranetTicketDetail | null>(row.detail_data, null);
    const inboxMeta = parseJson<AstranetInboxMeta | null>(row.inbox_meta, null);
    const incoming = detail ? buildExtractedFromDetail(detail, inboxMeta || {}) : extractTicketFromMessage(rawMessage);
    const extracted = mergeExtracted(current.extractedData, incoming);
    const status = current.processingStatus === "generated" ? "generated" : computeMessageStatus(extracted);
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
  const key = crypto.randomBytes(24).toString("hex");
  const db = getDb();
  db.prepare("INSERT INTO settings (key, value) VALUES ('astranet_bridge_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key);
  audit(user ?? null, "astranet.bridge.rotate", "setting", "astranet_bridge_key");
  return key;
}
