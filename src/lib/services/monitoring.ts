import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { getDb, nowIso, parseJson, projectRoot, toNum, toStr } from "../db";
import type { SessionUser } from "../auth";
import { AppError } from "./documents";
import { getAssetByTag } from "./assets";
import { ensureBridgeKey, extractAndStoreMessage, getAstranetMessage, matchAssetForTag, normalizeTagId, setMessageStatus, type ExtractedTicket } from "./astranet";

export type MonitoringTicket = {
  id: number;
  messageId: number | null;
  referenceTicket: string;
  problem: string | null;
  deviceProblem: string | null;
  tagId: string | null;
  tagIdNormalized: string | null;
  assetId: number | null;
  assetNumber: string | null;
  serialNumber: string | null;
  assetDescription: string | null;
  hostname: string | null;
  email: string | null;
  userName: string | null;
  fsUpdate: string | null;
  note: string | null;
  status: string;
  matchStatus: string | null;
  documentDocxPath: string | null;
  documentPdfPath: string | null;
  documentHtmlPath: string | null;
  fileSize: number | null;
  createdAt: string;
  updatedAt: string;
};

function mapRow(row: Record<string, unknown>): MonitoringTicket {
  return {
    id: toNum(row.id),
    messageId: row.message_id === null || row.message_id === undefined ? null : toNum(row.message_id),
    referenceTicket: String(row.reference_ticket ?? ""),
    problem: toStr(row.problem),
    deviceProblem: toStr(row.device_problem),
    tagId: toStr(row.tag_id),
    tagIdNormalized: toStr(row.tag_id_normalized),
    assetId: row.asset_id === null || row.asset_id === undefined ? null : toNum(row.asset_id),
    assetNumber: toStr(row.asset_number),
    serialNumber: toStr(row.serial_number),
    assetDescription: toStr(row.asset_description),
    hostname: toStr(row.hostname),
    email: toStr(row.email),
    userName: toStr(row.user_name),
    fsUpdate: toStr(row.fs_update),
    note: toStr(row.note),
    status: String(row.status ?? "draft"),
    matchStatus: toStr(row.match_status),
    documentDocxPath: toStr(row.document_docx_path),
    documentPdfPath: toStr(row.document_pdf_path),
    documentHtmlPath: toStr(row.document_html_path),
    fileSize: row.file_size === null || row.file_size === undefined ? null : toNum(row.file_size),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export function listMonitoringTickets(opts: { q?: string; limit?: number } = {}) {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.q) {
    where.push("(reference_ticket LIKE ? OR tag_id LIKE ? OR user_name LIKE ? OR problem LIKE ?)");
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(opts.limit || 50, 1), 200);
  const rows = db.prepare(`SELECT * FROM monitoring_tickets ${whereSql} ORDER BY datetime(created_at) DESC, id DESC LIMIT ?`).all(...params, limit);
  return rows.map(mapRow);
}

export function getMonitoringTicket(id: number): MonitoringTicket | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM monitoring_tickets WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function getMonitoringTicketByReference(referenceTicket: string): MonitoringTicket | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM monitoring_tickets WHERE reference_ticket = ? ORDER BY id DESC LIMIT 1").get(referenceTicket) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export type MonitoringDraft = {
  messageId?: number | null;
  referenceTicket: string;
  problem: string;
  deviceProblem: string;
  tagId: string;
  serialNumber: string;
  userName: string;
  fsUpdate: string;
  note: string;
};

function clean(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

function resolveAsset(tagId: string, serialOverride: string) {
  const match = matchAssetForTag(tagId);
  const asset = match.asset;
  const serialNumber = clean(serialOverride) || toStr(asset?.full_serial_number) || toStr(asset?.serial_number) || "";
  return { match, asset, serialNumber };
}

export function buildDraftFromMessage(messageId: number): { draft: MonitoringDraft; match: ReturnType<typeof matchAssetForTag>; extracted: ExtractedTicket } {
  let msg = getAstranetMessage(messageId);
  if (!msg) throw new AppError("Pesan inbox tidak ditemukan", 404, "not_found");
  let extracted = msg.extractedData;
  if (!extracted) {
    const updated = extractAndStoreMessage(messageId);
    extracted = updated.extractedData;
  }
  if (!extracted) throw new AppError("Gagal mengekstrak pesan", 422, "extract_failed");
  const match = matchAssetForTag(extracted.tagId);
  const asset = match.asset;
  const serialNumber = clean(extracted.serial) || toStr(asset?.full_serial_number) || toStr(asset?.serial_number) || "";
  const draft: MonitoringDraft = {
    messageId,
    referenceTicket: extracted.referenceTicket || "",
    problem: extracted.problem || "",
    deviceProblem: extracted.deviceProblem || "",
    tagId: extracted.tagId || (asset?.tag_id ?? "") || "",
    serialNumber,
    userName: extracted.userHint || toStr(asset?.email) || "",
    fsUpdate: extracted.fsUpdateHint || "",
    note: extracted.note || "",
  };
  return { draft, match, extracted };
}

function monitoringTemplatePath(): string {
  return path.join(projectRoot(), "storage", "monitoring_templates", "format-monitoring.docx");
}

function generateDocxFromTemplate(fields: {
  problem: string;
  deviceProblem: string;
  tagId: string;
  serial: string;
  referenceTicket: string;
  user: string;
  fsUpdate: string;
  note: string;
}, baseName: string) {
  const template = monitoringTemplatePath();
  if (!fs.existsSync(template)) throw new AppError("Template monitoring (format-monitoring.docx) tidak ditemukan", 500, "template_missing");
  const python = path.join(projectRoot(), ".venv", "bin", "python");
  const script = path.join(projectRoot(), "scripts", "generate_monitoring_docx.py");
  if (!fs.existsSync(python)) throw new AppError("Python venv tidak ditemukan", 500, "python_missing");
  const outDir = path.join(projectRoot(), "storage", "documents");
  fs.mkdirSync(outDir, { recursive: true });
  const safe = baseName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const stamp = Date.now();
  const outDocx = path.join(outDir, `${safe}-${stamp}.docx`);
  const outPdf = path.join(outDir, `${safe}-${stamp}.pdf`);
  const res = spawnSync(
    python,
    [
      script,
      "--template", template,
      "--out-docx", outDocx,
      "--out-pdf", outPdf,
      "--problem", fields.problem,
      "--device-problem", fields.deviceProblem,
      "--tag-id", fields.tagId,
      "--serial", fields.serial,
      "--reference-ticket", fields.referenceTicket,
      "--user", fields.user,
      "--fs-update", fields.fsUpdate,
      "--note", fields.note,
    ],
    { encoding: "utf-8", timeout: 120000 },
  );
  if (res.status !== 0) {
    const err = (res.stderr || res.stdout || "Gagal generate DOCX").slice(-800);
    throw new AppError(`Gagal generate dokumen monitoring: ${err}`, 500, "docx_generate_failed");
  }
  if (!fs.existsSync(outDocx)) throw new AppError("File DOCX tidak dihasilkan", 500, "docx_missing");
  const pdfExists = fs.existsSync(outPdf);
  const size = fs.statSync(outDocx).size + (pdfExists ? fs.statSync(outPdf).size : 0);
  return { docxPath: outDocx, pdfPath: pdfExists ? outPdf : null, fileSize: size };
}

function relativeToRoot(p: string | null): string | null {
  if (!p) return null;
  return path.relative(projectRoot(), p).split(path.sep).join("/");
}

export function createMonitoringDocument(input: MonitoringDraft & { regenerateId?: number | null; forceNewVersion?: boolean }, user?: SessionUser | null) {
  const db = getDb();
  ensureBridgeKey();
  const referenceTicket = clean(input.referenceTicket);
  const problem = clean(input.problem);
  const deviceProblem = clean(input.deviceProblem);
  const tagIdRaw = clean(input.tagId);
  const userName = clean(input.userName);
  const fsUpdate = clean(input.fsUpdate);
  const note = String(input.note ?? "").trim();

  if (!referenceTicket) throw new AppError("Refer Tiket Problem wajib diisi", 400, "reference_required");
  if (!problem) throw new AppError("Problem wajib diisi", 400, "problem_required");
  if (!tagIdRaw) throw new AppError("Tag ID wajib diisi", 400, "tag_required");
  if (!userName) throw new AppError("User wajib diisi", 400, "user_required");
  if (!fsUpdate) throw new AppError("FS Update wajib diisi", 400, "fs_update_required");

  const { match, asset, serialNumber } = resolveAsset(tagIdRaw, input.serialNumber);
  const normalized = normalizeTagId(tagIdRaw);

  if (!serialNumber) {
    throw new AppError("Serial number tidak ditemukan. Pastikan Tag ID cocok dengan database aset atau isi serial secara manual.", 422, "serial_required", { matchStatus: match.status });
  }
  if (match.status === "duplicate") {
    throw new AppError("Tag ID memiliki lebih dari satu kecocokan aset. Periksa data aset.", 409, "duplicate_asset", { candidates: match.candidates.map((c) => ({ id: c.id, tagId: c.tag_id, assetNumber: c.asset_number, serial: c.full_serial_number || c.serial_number })) });
  }

  const existing = db.prepare("SELECT * FROM monitoring_tickets WHERE reference_ticket = ? ORDER BY id DESC LIMIT 1").get(referenceTicket) as Record<string, unknown> | undefined;
  if (existing && !input.regenerateId && !input.forceNewVersion) {
    throw new AppError("Refer Tiket Problem sudah pernah dibuat.", 409, "duplicate_ticket", { ticketId: toNum(existing.id) });
  }

  const snapshot = {
    referenceTicket,
    problem,
    deviceProblem,
    tagId: normalized.display || tagIdRaw,
    tagIdNormalized: normalized.normalized,
    serialNumber,
    userName,
    fsUpdate,
    note,
    asset: asset ? { id: asset.id, tag_id: asset.tag_id, asset_number: asset.asset_number, full_serial_number: asset.full_serial_number, serial_number: asset.serial_number, asset_description: asset.asset_description, hostname: asset.hostname, email: asset.email } : null,
    matchedAt: nowIso(),
  };

  const baseName = `monitoring-${referenceTicket}`;
  const generated = generateDocxFromTemplate(
    { problem, deviceProblem, tagId: normalized.display || tagIdRaw, serial: serialNumber, referenceTicket, user: userName, fsUpdate, note },
    baseName,
  );

  const ts = nowIso();
  let ticketId: number;
  if (input.regenerateId) {
    const target = db.prepare("SELECT * FROM monitoring_tickets WHERE id = ?").get(input.regenerateId) as Record<string, unknown> | undefined;
    if (!target) throw new AppError("Dokumen monitoring tidak ditemukan", 404, "not_found");
    // remove old files
    for (const p of [toStr(target.document_docx_path), toStr(target.document_pdf_path), toStr(target.document_html_path)]) {
      if (p) {
        const abs = path.isAbsolute(p) ? p : path.join(projectRoot(), p);
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch { /* ignore */ }
      }
    }
    db.prepare(
      `UPDATE monitoring_tickets SET message_id = ?, reference_ticket = ?, problem = ?, device_problem = ?, tag_id = ?, tag_id_normalized = ?, asset_id = ?, asset_number = ?, serial_number = ?, asset_description = ?, hostname = ?, email = ?, user_name = ?, fs_update = ?, note = ?, status = 'generated', match_status = ?, document_docx_path = ?, document_pdf_path = ?, document_html_path = NULL, file_size = ?, snapshot = ?, updated_at = ? WHERE id = ?`,
    ).run(
      input.messageId ?? toStr(target.message_id) ?? null,
      referenceTicket, problem, deviceProblem || null, normalized.display || tagIdRaw, normalized.normalized,
      asset?.id ?? null, asset?.asset_number ?? null, serialNumber, asset?.asset_description ?? null, asset?.hostname ?? null, asset?.email ?? null,
      userName, fsUpdate, note || null, match.status,
      relativeToRoot(generated.docxPath), relativeToRoot(generated.pdfPath), generated.fileSize, JSON.stringify(snapshot), ts, input.regenerateId,
    );
    ticketId = input.regenerateId;
  } else {
    const ins = db.prepare(
      `INSERT INTO monitoring_tickets (message_id, reference_ticket, problem, device_problem, tag_id, tag_id_normalized, asset_id, asset_number, serial_number, asset_description, hostname, email, user_name, fs_update, note, status, match_status, document_docx_path, document_pdf_path, file_size, snapshot, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'generated', ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      input.messageId ?? null,
      referenceTicket, problem, deviceProblem || null, normalized.display || tagIdRaw, normalized.normalized,
      asset?.id ?? null, asset?.asset_number ?? null, serialNumber, asset?.asset_description ?? null, asset?.hostname ?? null, asset?.email ?? null,
      userName, fsUpdate, note || null, match.status,
      relativeToRoot(generated.docxPath), relativeToRoot(generated.pdfPath), generated.fileSize, JSON.stringify(snapshot), user?.id ?? null, ts, ts,
    );
    ticketId = toNum(ins.lastInsertRowid);
  }

  if (input.messageId) {
    setMessageStatus(input.messageId, "generated", null);
  }

  db.prepare(
    `INSERT INTO audit_log (user_id, username, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, 'monitoring_ticket', ?, ?, ?)`,
  ).run(user?.id ?? null, user?.username ?? null, input.regenerateId ? "monitoring.regenerate" : "monitoring.generate", String(ticketId), JSON.stringify({ referenceTicket, tagId: normalized.normalized, matchStatus: match.status }), ts);

  return { ticketId, referenceTicket, matchStatus: match.status, assetFound: !!asset, serialNumber, docxPath: relativeToRoot(generated.docxPath), pdfPath: relativeToRoot(generated.pdfPath) };
}

export function deleteMonitoringTicket(id: number, user?: SessionUser | null) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM monitoring_tickets WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("Dokumen monitoring tidak ditemukan", 404, "not_found");
  for (const p of [toStr(row.document_docx_path), toStr(row.document_pdf_path), toStr(row.document_html_path)]) {
    if (p) {
      const abs = path.isAbsolute(p) ? p : path.join(projectRoot(), p);
      try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch { /* ignore */ }
    }
  }
  db.prepare("DELETE FROM monitoring_tickets WHERE id = ?").run(id);
  db.prepare(`INSERT INTO audit_log (user_id, username, action, entity_type, entity_id, details, created_at) VALUES (?, ?, 'monitoring.delete', 'monitoring_ticket', ?, ?, ?)`)
    .run(user?.id ?? null, user?.username ?? null, String(id), JSON.stringify({ referenceTicket: toStr(row.reference_ticket) }), nowIso());
}
