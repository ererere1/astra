import fs from "node:fs";
import { audit, getDb, nowIso, parseJson, toNum, toStr } from "../db";
import { generatePdfFromHtml, relativeToRoot, safeUnlink } from "../documents/pdf";
import { renderDocumentHtml } from "../documents/render";
import {
  completenessFor,
  guessCategory,
  templateByKey,
  type DocumentTypeKey,
} from "../documents/templates";
import type { DocumentAsset, TicketInput } from "../documents/types";
import { getAssetByTag, type AssetRecord } from "./assets";
import { renderSlots } from "./signatures";
import type { SessionUser } from "../auth";

export class AppError extends Error {
  status: number;
  code: string;
  extra?: unknown;
  constructor(message: string, status = 400, code = "bad_request", extra?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export type CreateDocumentInput = {
  ticket_number: string;
  document_type: DocumentTypeKey;
  document_date: string;
  requester: string;
  from_code?: string | null;
  from_name?: string | null;
  to_code?: string | null;
  to_name?: string | null;
  location?: string | null;
  notes?: string | null;
  assets: Array<{
    tag_id: string;
    category_device?: string | null;
    completeness?: string | null;
    user_name?: string | null;
  }>;
};

function validateDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError("Format tanggal harus YYYY-MM-DD", 400);
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) throw new AppError("Tanggal tidak valid", 400);
  return value;
}

function validateTicketNumber(value: string): string {
  const v = (value || "").trim();
  if (!/^[A-Za-z0-9._/-]{3,40}$/.test(v)) {
    throw new AppError("Nomor tiket tidak valid (3-40 karakter, huruf/angka/.-_/)", 400);
  }
  return v;
}

export function ticketRowToInput(row: Record<string, unknown>): TicketInput {
  return {
    ticket_number: String(row.ticket_number ?? ""),
    document_type: String(row.document_type ?? ""),
    requester: toStr(row.requester),
    document_date: String(row.document_date ?? ""),
    from_code: toStr(row.from_code),
    from_name: toStr(row.from_name),
    to_code: toStr(row.to_code),
    to_name: toStr(row.to_name),
    location: toStr(row.location),
    notes: toStr(row.notes),
  };
}

function snapshotToAsset(snapshot: Record<string, unknown>, ta: Record<string, unknown>, templateKey: string): DocumentAsset {
  const category = toStr(ta.category_device) || guessCategory(toStr(snapshot.asset_description));
  const completeness =
    toStr(ta.completeness) || completenessFor(templateKey, category);
  return {
    tag_id: toStr(ta.tag_id) || toStr(snapshot.tag_id) || "",
    asset_number: toStr(snapshot.asset_number),
    full_serial_number: toStr(snapshot.full_serial_number),
    serial_number: toStr(snapshot.serial_number),
    asset_description: toStr(snapshot.asset_description),
    email: toStr(snapshot.email),
    user_name: toStr(ta.user_name) || toStr(snapshot.email),
    category_device: category || null,
    completeness: completeness || null,
    warranty_end: toStr(snapshot.warranty_end),
    hostname: toStr(snapshot.hostname),
    room: toStr(snapshot.room),
  };
}

export function ticketAssetsForRender(ticketId: number, templateKey: string): DocumentAsset[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ta.*, a.raw_data AS live_raw FROM ticket_assets ta
       LEFT JOIN assets a ON a.id = ta.asset_id
       WHERE ta.ticket_id = ? ORDER BY ta.sort_order, ta.id`,
    )
    .all(ticketId);
  return rows.map((row) => {
    const snapshot = parseJson<Record<string, unknown>>(row.snapshot, {});
    if (Object.keys(snapshot).length === 0 && row.asset_id) {
      const live = db.prepare("SELECT * FROM assets WHERE id = ?").get(toNum(row.asset_id)) as Record<string, unknown> | undefined;
      if (live) Object.assign(snapshot, live);
    }
    return snapshotToAsset(snapshot, row, templateKey);
  });
}

export async function generateDocumentForTicket(ticketId: number, user?: SessionUser | null) {
  const db = getDb();
  const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(ticketId) as Record<string, unknown> | undefined;
  if (!ticket) throw new AppError("Tiket tidak ditemukan", 404, "not_found");
  const template = templateByKey(String(ticket.document_type));
  if (!template) throw new AppError("Jenis dokumen tidak dikenal", 400, "invalid_type");

  const assets = ticketAssetsForRender(ticketId, template.key);
  if (assets.length === 0) throw new AppError("Tiket belum memiliki aset", 400, "no_assets");

  const { slots, missing } = renderSlots(template.key);
  if (missing.length > 0) {
    throw new AppError(
      `Tanda tangan wajib belum tersedia: ${missing.join(", ")}. Hubungi administrator.`,
      422,
      "signature_missing",
      { missing },
    );
  }

  const input = ticketRowToInput(ticket);
  const { html, pageCount } = renderDocumentHtml(template.key, input, assets, slots);
  const baseName = `${input.ticket_number}-${template.key}`;
  const result = await generatePdfFromHtml(html, baseName);

  const existing = db
    .prepare("SELECT * FROM documents WHERE ticket_id = ? ORDER BY id DESC LIMIT 1")
    .get(ticketId) as Record<string, unknown> | undefined;
  let documentId: number;
  if (existing) {
    safeUnlink(toStr(existing.pdf_path));
    safeUnlink(toStr(existing.html_path));
    db.prepare(
      `UPDATE documents SET document_type = ?, pdf_path = ?, html_path = ?, status = 'generated',
       file_size = ?, generated_at = ? WHERE id = ?`,
    ).run(
      template.key,
      relativeToRoot(result.pdfPath),
      relativeToRoot(result.htmlPath),
      result.fileSize,
      nowIso(),
      toNum(existing.id),
    );
    documentId = toNum(existing.id);
  } else {
    const ins = db.prepare(
      `INSERT INTO documents (ticket_id, document_type, pdf_path, html_path, status, file_size, generated_at)
       VALUES (?, ?, ?, ?, 'generated', ?, ?)`,
    ).run(
      ticketId,
      template.key,
      relativeToRoot(result.pdfPath),
      relativeToRoot(result.htmlPath),
      result.fileSize,
      nowIso(),
    );
    documentId = toNum(ins.lastInsertRowid);
  }
  db.prepare("UPDATE tickets SET status = 'generated', updated_at = ? WHERE id = ?").run(nowIso(), ticketId);
  audit(user ?? null, "document.generate", "document", documentId, {
    ticket: input.ticket_number,
    type: template.key,
    pages: pageCount,
  });
  return { documentId, ticketId, pageCount, fileSize: result.fileSize };
}

export async function createTicketAndDocument(input: CreateDocumentInput, user?: SessionUser | null) {
  const db = getDb();
  const template = templateByKey(input.document_type);
  if (!template) throw new AppError("Jenis dokumen tidak valid", 400, "invalid_type");
  const ticketNumber = validateTicketNumber(input.ticket_number);
  const documentDate = validateDate(input.document_date);
  const requester = (input.requester || "").trim();
  if (!requester) throw new AppError("Requester wajib diisi", 400, "requester_required");
  if (!Array.isArray(input.assets) || input.assets.length === 0) {
    throw new AppError("Minimal satu aset (Tag ID) harus ditambahkan", 400, "assets_required");
  }
  if (input.assets.length > 200) throw new AppError("Maksimal 200 aset per tiket", 400);

  const existingTicket = db
    .prepare("SELECT t.id, d.id AS document_id FROM tickets t LEFT JOIN documents d ON d.ticket_id = t.id WHERE t.ticket_number = ? LIMIT 1")
    .get(ticketNumber) as Record<string, unknown> | undefined;
  if (existingTicket) {
    throw new AppError(
      `Nomor tiket ${ticketNumber} sudah digunakan`,
      409,
      "duplicate_ticket",
      { ticketId: toNum(existingTicket.id), documentId: existingTicket.document_id ? toNum(existingTicket.document_id) : null },
    );
  }

  const seen = new Set<string>();
  const resolved: Array<{ asset: AssetRecord; category: string; completeness: string; user_name: string | null }> = [];
  const missing: string[] = [];
  for (const item of input.assets) {
    const tag = (item.tag_id || "").trim();
    if (!tag) continue;
    const key = tag.toUpperCase();
    if (seen.has(key)) throw new AppError(`Tag ID duplikat: ${tag}`, 400, "duplicate_tag");
    seen.add(key);
    const asset = getAssetByTag(tag);
    if (!asset) {
      missing.push(tag);
      continue;
    }
    const category = (item.category_device || guessCategory(asset.asset_description)).trim();
    const completeness =
      (item.completeness || "").trim() || completenessFor(template.key, category);
    resolved.push({ asset, category, completeness, user_name: item.user_name?.trim() || null });
  }
  if (missing.length) {
    throw new AppError(`Tag ID tidak ditemukan: ${missing.join(", ")}`, 404, "asset_not_found", { missing });
  }

  const { missing: missingSignatures } = renderSlots(template.key);
  if (missingSignatures.length > 0) {
    throw new AppError(
      `Tanda tangan wajib belum tersedia: ${missingSignatures.join(", ")}. Hubungi administrator.`,
      422,
      "signature_missing",
      { missing: missingSignatures },
    );
  }

  let ticketId = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    const ins = db.prepare(
      `INSERT INTO tickets (ticket_number, document_type, requester, document_date, from_code, from_name,
        to_code, to_name, location, notes, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    ).run(
      ticketNumber,
      template.key,
      requester,
      documentDate,
      input.from_code?.trim() || null,
      input.from_name?.trim() || null,
      input.to_code?.trim() || null,
      input.to_name?.trim() || null,
      input.location?.trim() || null,
      input.notes?.trim() || null,
      user?.id ?? null,
    );
    ticketId = toNum(ins.lastInsertRowid);
    const insAsset = db.prepare(
      `INSERT INTO ticket_assets (ticket_id, asset_id, tag_id, category_device, completeness, user_name,
        additional_data, snapshot, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    resolved.forEach((item, index) => {
      insAsset.run(
        ticketId,
        item.asset.id,
        item.asset.tag_id,
        item.category,
        item.completeness,
        item.user_name,
        null,
        JSON.stringify(item.asset),
        index,
      );
    });
    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  }

  audit(user ?? null, "ticket.create", "ticket", ticketId, {
    ticket: ticketNumber,
    type: template.key,
    assets: resolved.length,
  });

  try {
    const result = await generateDocumentForTicket(ticketId, user);
    return { ...result, ticketNumber };
  } catch (err) {
    throw new AppError(
      err instanceof AppError ? err.message : "Dokumen gagal dibuat",
      err instanceof AppError ? err.status : 500,
      err instanceof AppError ? err.code : "generation_failed",
      { ticketId, ticketNumber },
    );
  }
}

export function listDocuments(opts: {
  q?: string;
  type?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}) {
  const db = getDb();
  const page = Math.max(1, opts.page || 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize || 20));
  const offset = (page - 1) * pageSize;
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.q) {
    where.push("(t.ticket_number LIKE ? OR t.requester LIKE ? OR t.from_name LIKE ? OR t.to_name LIKE ?)");
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  if (opts.type) {
    where.push("t.document_type = ?");
    params.push(opts.type);
  }
  if (opts.dateFrom) {
    where.push("t.document_date >= ?");
    params.push(opts.dateFrom);
  }
  if (opts.dateTo) {
    where.push("t.document_date <= ?");
    params.push(opts.dateTo);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = toNum(
    db.prepare(`SELECT COUNT(*) AS n FROM documents d JOIN tickets t ON t.id = d.ticket_id ${whereSql}`).get(...params)?.n,
  );
  const rows = db
    .prepare(
      `SELECT d.id, d.document_type, d.status, d.file_size, d.generated_at, d.created_at,
        t.id AS ticket_id, t.ticket_number, t.requester, t.document_date, t.from_name, t.to_name,
        (SELECT COUNT(*) FROM ticket_assets ta WHERE ta.ticket_id = t.id) AS asset_count
       FROM documents d JOIN tickets t ON t.id = d.ticket_id
       ${whereSql} ORDER BY d.created_at DESC, d.id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, offset);
  return {
    items: rows.map((r) => ({
      id: toNum(r.id),
      ticketId: toNum(r.ticket_id),
      ticketNumber: String(r.ticket_number),
      documentType: String(r.document_type),
      requester: toStr(r.requester),
      documentDate: String(r.document_date),
      fromName: toStr(r.from_name),
      toName: toStr(r.to_name),
      status: String(r.status),
      fileSize: r.file_size === null ? null : toNum(r.file_size),
      generatedAt: toStr(r.generated_at),
      createdAt: String(r.created_at),
      assetCount: toNum(r.asset_count),
    })),
    total,
    page,
    pageSize,
  };
}

export function getDocument(id: number) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT d.*, t.ticket_number, t.requester, t.document_date, t.from_code, t.from_name,
        t.to_code, t.to_name, t.location, t.notes, t.status AS ticket_status, t.created_at AS ticket_created_at
       FROM documents d JOIN tickets t ON t.id = d.ticket_id WHERE d.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const assets = db
    .prepare("SELECT * FROM ticket_assets WHERE ticket_id = ? ORDER BY sort_order, id")
    .all(toNum(row.ticket_id))
    .map((a) => ({
      id: toNum(a.id),
      tagId: toStr(a.tag_id),
      categoryDevice: toStr(a.category_device),
      completeness: toStr(a.completeness),
      userName: toStr(a.user_name),
      snapshot: parseJson<Record<string, unknown>>(a.snapshot, {}),
    }));
  return {
    id: toNum(row.id),
    ticketId: toNum(row.ticket_id),
    documentType: String(row.document_type),
    status: String(row.status),
    pdfPath: toStr(row.pdf_path),
    htmlPath: toStr(row.html_path),
    fileSize: row.file_size === null ? null : toNum(row.file_size),
    generatedAt: toStr(row.generated_at),
    createdAt: String(row.created_at),
    ticket: {
      ticketNumber: String(row.ticket_number),
      requester: toStr(row.requester),
      documentDate: String(row.document_date),
      fromCode: toStr(row.from_code),
      fromName: toStr(row.from_name),
      toCode: toStr(row.to_code),
      toName: toStr(row.to_name),
      location: toStr(row.location),
      notes: toStr(row.notes),
      status: String(row.ticket_status),
      createdAt: String(row.ticket_created_at),
    },
    assets,
  };
}

export function deleteDocument(id: number, user?: SessionUser | null) {
  const db = getDb();
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!doc) throw new AppError("Dokumen tidak ditemukan", 404, "not_found");
  const ticketId = toNum(doc.ticket_id);
  safeUnlink(toStr(doc.pdf_path));
  safeUnlink(toStr(doc.html_path));
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    db.prepare("DELETE FROM tickets WHERE id = ?").run(ticketId);
    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  }
  audit(user ?? null, "document.delete", "document", id, { ticketId });
  return true;
}

export async function regenerateDocument(documentId: number, user?: SessionUser | null) {
  const db = getDb();
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId) as Record<string, unknown> | undefined;
  if (!doc) throw new AppError("Dokumen tidak ditemukan", 404, "not_found");
  return generateDocumentForTicket(toNum(doc.ticket_id), user);
}

export function dashboardStats() {
  const db = getDb();
  const totalAssets = toNum(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n);
  const totalDocuments = toNum(db.prepare("SELECT COUNT(*) AS n FROM documents").get()?.n);
  const todayDocuments = toNum(
    db.prepare("SELECT COUNT(*) AS n FROM documents WHERE date(created_at) = date('now','localtime')").get()?.n,
  );
  const todayTickets = toNum(
    db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE date(created_at) = date('now','localtime')").get()?.n,
  );
  const totalTickets = toNum(db.prepare("SELECT COUNT(*) AS n FROM tickets").get()?.n);
  const recent = listDocuments({ page: 1, pageSize: 8 }).items;
  return { totalAssets, totalDocuments, todayDocuments, todayTickets, totalTickets, recent };
}

export function documentFilePaths(id: number): { pdf: string | null; html: string | null } {
  const db = getDb();
  const row = db.prepare("SELECT pdf_path, html_path FROM documents WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) return { pdf: null, html: null };
  return { pdf: toStr(row.pdf_path), html: toStr(row.html_path) };
}

export function readDocumentFile(relPath: string | null): { abs: string; exists: boolean } {
  if (!relPath) return { abs: "", exists: false };
  const abs = relPath.startsWith("/") ? relPath : `${process.cwd()}/${relPath}`;
  return { abs, exists: fs.existsSync(abs) };
}
