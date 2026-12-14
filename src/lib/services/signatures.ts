import fs from "node:fs";
import path from "node:path";
import { getDb, projectRoot, toNum, toStr } from "../db";
import type { RenderSlot } from "../documents/types";

export type SignatureRecord = {
  id: number;
  name: string;
  file_path: string;
  signature_role: string;
  source_file: string | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  active: number;
  created_at: string;
};

function mapSignature(row: Record<string, unknown>): SignatureRecord {
  return {
    id: toNum(row.id),
    name: String(row.name ?? ""),
    file_path: String(row.file_path ?? ""),
    signature_role: String(row.signature_role ?? "signature"),
    source_file: toStr(row.source_file),
    mime_type: toStr(row.mime_type),
    width: row.width === null || row.width === undefined ? null : toNum(row.width),
    height: row.height === null || row.height === undefined ? null : toNum(row.height),
    active: toNum(row.active),
    created_at: String(row.created_at ?? ""),
  };
}

export function listSignatures(role?: string): SignatureRecord[] {
  const db = getDb();
  const rows = role
    ? db.prepare("SELECT * FROM signatures WHERE signature_role = ? ORDER BY id").all(role)
    : db.prepare("SELECT * FROM signatures ORDER BY signature_role, id").all();
  return rows.map(mapSignature);
}

export function getSignature(id: number): SignatureRecord | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM signatures WHERE id = ?").get(id);
  return row ? mapSignature(row) : null;
}

export function absolutePath(rel: string): string {
  return path.isAbsolute(rel) ? rel : path.join(projectRoot(), rel);
}

export type SlotRecord = {
  id: number;
  template_key: string;
  slot_key: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  required: boolean;
  sort_order: number;
  signature_id: number | null;
  signature_name: string | null;
  file_path: string | null;
  natural_w: number | null;
  natural_h: number | null;
};

export function listSlots(templateKey?: string): SlotRecord[] {
  const db = getDb();
  const base = `SELECT s.*, sig.name AS signature_name, sig.file_path AS file_path,
      sig.width AS natural_w, sig.height AS natural_h
    FROM signature_slots s LEFT JOIN signatures sig ON sig.id = s.signature_id AND sig.active = 1`;
  const rows = templateKey
    ? db.prepare(`${base} WHERE s.template_key = ? ORDER BY s.template_key, s.sort_order, s.id`).all(templateKey)
    : db.prepare(`${base} ORDER BY s.template_key, s.sort_order, s.id`).all();
  return rows.map((row) => ({
    id: toNum(row.id),
    template_key: String(row.template_key),
    slot_key: String(row.slot_key),
    label: String(row.label),
    kind: String(row.kind),
    x: Number(row.x),
    y: Number(row.y),
    w: Number(row.w),
    h: Number(row.h),
    required: toNum(row.required) === 1,
    sort_order: toNum(row.sort_order),
    signature_id: row.signature_id === null || row.signature_id === undefined ? null : toNum(row.signature_id),
    signature_name: toStr(row.signature_name),
    file_path: toStr(row.file_path),
    natural_w: row.natural_w === null || row.natural_w === undefined ? null : toNum(row.natural_w),
    natural_h: row.natural_h === null || row.natural_h === undefined ? null : toNum(row.natural_h),
  }));
}

export function renderSlots(templateKey: string): { slots: RenderSlot[]; missing: string[] } {
  const records = listSlots(templateKey);
  const missing: string[] = [];
  const slots: RenderSlot[] = records.map((slot) => {
    const abs = slot.file_path ? absolutePath(slot.file_path) : null;
    const exists = abs ? fs.existsSync(abs) : false;
    if (slot.required && !exists) missing.push(slot.label);
    return {
      slot_key: slot.slot_key,
      label: slot.label,
      kind: slot.kind,
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      required: slot.required,
      filePath: exists ? abs : null,
      naturalW: slot.natural_w,
      naturalH: slot.natural_h,
    };
  });
  return { slots, missing };
}

export function assignSlot(slotId: number, signatureId: number | null) {
  const db = getDb();
  db.prepare("UPDATE signature_slots SET signature_id = ? WHERE id = ?").run(signatureId, slotId);
}

export function updateSlotBox(slotId: number, box: { x?: number; y?: number; w?: number; h?: number }) {
  const db = getDb();
  const current = db.prepare("SELECT * FROM signature_slots WHERE id = ?").get(slotId) as Record<string, unknown> | undefined;
  if (!current) return false;
  db.prepare("UPDATE signature_slots SET x = ?, y = ?, w = ?, h = ? WHERE id = ?").run(
    box.x ?? Number(current.x),
    box.y ?? Number(current.y),
    box.w ?? Number(current.w),
    box.h ?? Number(current.h),
    slotId,
  );
  return true;
}

export function signatureFile(id: number): { abs: string; mime: string } | null {
  const sig = getSignature(id);
  if (!sig) return null;
  const abs = absolutePath(sig.file_path);
  if (!fs.existsSync(abs)) return null;
  return { abs, mime: sig.mime_type || "application/octet-stream" };
}
