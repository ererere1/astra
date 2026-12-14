import { getDb, parseJson, toNum, toStr } from "../db";

export type AssetRecord = {
  id: number;
  uid: string;
  tag_id: string | null;
  full_serial_number: string | null;
  email: string | null;
  company_code: string | null;
  business_area: string | null;
  asset_number: string | null;
  sub_number: string | null;
  asset_description: string | null;
  asset_description_group: string | null;
  asset_description_full: string | null;
  serial_number: string | null;
  hostname: string | null;
  inventory_number: string | null;
  cost_center: string | null;
  responsible_cost_center: string | null;
  asset_type: string | null;
  room: string | null;
  warranty_end: string | null;
  raw_data: Record<string, unknown> | null;
};

function mapAsset(row: Record<string, unknown>): AssetRecord {
  return {
    id: toNum(row.id),
    uid: String(row.uid ?? ""),
    tag_id: toStr(row.tag_id),
    full_serial_number: toStr(row.full_serial_number),
    email: toStr(row.email),
    company_code: toStr(row.company_code),
    business_area: toStr(row.business_area),
    asset_number: toStr(row.asset_number),
    sub_number: toStr(row.sub_number),
    asset_description: toStr(row.asset_description),
    asset_description_group: toStr(row.asset_description_group),
    asset_description_full: toStr(row.asset_description_full),
    serial_number: toStr(row.serial_number),
    hostname: toStr(row.hostname),
    inventory_number: toStr(row.inventory_number),
    cost_center: toStr(row.cost_center),
    responsible_cost_center: toStr(row.responsible_cost_center),
    asset_type: toStr(row.asset_type),
    room: toStr(row.room),
    warranty_end: toStr(row.warranty_end),
    raw_data: row.raw_data ? parseJson<Record<string, unknown> | null>(row.raw_data, null) : null,
  };
}

export function getAssetByTag(tagId: string): AssetRecord | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM assets WHERE tag_id = ? COLLATE NOCASE LIMIT 1").get(tagId.trim());
  return row ? mapAsset(row) : null;
}

export function lookupAssets(query: string, limit = 20): AssetRecord[] {
  const db = getDb();
  const q = query.trim();
  if (!q) return [];
  const rows = db
    .prepare(
      `SELECT * FROM assets
       WHERE tag_id = ? COLLATE NOCASE
          OR asset_number = ? COLLATE NOCASE
          OR serial_number = ? COLLATE NOCASE
          OR full_serial_number = ? COLLATE NOCASE
       LIMIT ?`,
    )
    .all(q, q, q, q, limit);
  if (rows.length > 0) return rows.map(mapAsset);
  const like = `%${q}%`;
  return db
    .prepare(
      `SELECT * FROM assets
       WHERE tag_id LIKE ? COLLATE NOCASE
          OR asset_number LIKE ? COLLATE NOCASE
          OR serial_number LIKE ? COLLATE NOCASE
          OR full_serial_number LIKE ? COLLATE NOCASE
          OR asset_description LIKE ? COLLATE NOCASE
          OR email LIKE ? COLLATE NOCASE
       ORDER BY tag_id LIMIT ?`,
    )
    .all(like, like, like, like, like, like, limit)
    .map(mapAsset);
}

export function searchAssets(query: string, page = 1, pageSize = 25) {
  const db = getDb();
  const q = (query || "").trim();
  const offset = (Math.max(1, page) - 1) * pageSize;
  if (!q) {
    const total = toNum(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n);
    const rows = db
      .prepare("SELECT * FROM assets ORDER BY id LIMIT ? OFFSET ?")
      .all(pageSize, offset);
    return { items: rows.map(mapAsset), total, page, pageSize };
  }
  const like = `%${q}%`;
  const where = `WHERE tag_id LIKE ? COLLATE NOCASE OR asset_number LIKE ? COLLATE NOCASE
      OR serial_number LIKE ? COLLATE NOCASE OR full_serial_number LIKE ? COLLATE NOCASE
      OR email LIKE ? COLLATE NOCASE OR asset_description LIKE ? COLLATE NOCASE
      OR hostname LIKE ? COLLATE NOCASE`;
  const params = [like, like, like, like, like, like, like];
  const total = toNum(db.prepare(`SELECT COUNT(*) AS n FROM assets ${where}`).get(...params)?.n);
  const rows = db
    .prepare(`SELECT * FROM assets ${where} ORDER BY id LIMIT ? OFFSET ?`)
    .all(...params, pageSize, offset);
  return { items: rows.map(mapAsset), total, page, pageSize };
}

export function assetCount(): number {
  const db = getDb();
  return toNum(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n);
}
