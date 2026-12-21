import "server-only";

import { getDb, nowIso, parseJson, toNum, toStr } from "../../db";
import type { NetflowIpGroup, NetflowResolveIpRow } from "@/lib/types/netflow-analyzer";

export const NETFLOW_SNAPSHOT_MAX_AGE_MS = 15 * 60 * 1000;

export function isFresh(fetchedAt: string | null | undefined, maxAgeMs = NETFLOW_SNAPSHOT_MAX_AGE_MS): boolean {
  if (!fetchedAt) return false;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(fetchedAt) ? `${fetchedAt.replace(" ", "T")}Z` : fetchedAt;
  const time = Date.parse(normalized);
  if (!Number.isFinite(time)) return false;
  return Date.now() - time <= maxAgeMs;
}

export type NetflowBridgeStatus = {
  url: string;
  reachable: boolean;
  loginRequired: boolean;
  page: string;
  checkedAt: string;
};

type SnapshotRow = {
  id: number;
  kind: string;
  cacheKey: string;
  query: string | null;
  groupId: string | null;
  groupName: string | null;
  payload: unknown;
  itemCount: number;
  sourceUrl: string | null;
  fetchedAt: string;
};

function mapRow(row: Record<string, unknown>): SnapshotRow {
  return {
    id: toNum(row.id),
    kind: String(row.kind ?? ""),
    cacheKey: String(row.cache_key ?? ""),
    query: toStr(row.query),
    groupId: toStr(row.group_id),
    groupName: toStr(row.group_name),
    payload: parseJson<unknown>(row.payload, []),
    itemCount: toNum(row.item_count),
    sourceUrl: toStr(row.source_url),
    fetchedAt: String(row.fetched_at ?? ""),
  };
}

function store(kind: string, cacheKey: string, payload: unknown, meta: { query?: string | null; groupId?: string | null; groupName?: string | null; sourceUrl?: string | null }) {
  const db = getDb();
  const items = Array.isArray(payload) ? payload : [];
  db.prepare("DELETE FROM netflow_snapshots WHERE kind = ? AND cache_key = ?").run(kind, cacheKey);
  const ins = db.prepare(
    `INSERT INTO netflow_snapshots (kind, cache_key, query, group_id, group_name, payload, item_count, source_url, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(kind, cacheKey, meta.query ?? null, meta.groupId ?? null, meta.groupName ?? null, JSON.stringify(payload), items.length, meta.sourceUrl ?? null, nowIso());
  return mapRow(db.prepare("SELECT * FROM netflow_snapshots WHERE id = ?").get(toNum(ins.lastInsertRowid)) as Record<string, unknown>);
}

export function storeIpGroupsSnapshot(items: NetflowIpGroup[], query: string, sourceUrl?: string | null) {
  return store("ip_groups", "latest", items, { query, sourceUrl });
}

export function storeResolveIpSnapshot(groupId: string, groupName: string, items: NetflowResolveIpRow[], sourceUrl?: string | null) {
  return store("resolve_ip", groupId, items, { groupId, groupName, sourceUrl });
}

export function getLatestIpGroupsSnapshot(): SnapshotRow | null {
  const row = getDb().prepare("SELECT * FROM netflow_snapshots WHERE kind = 'ip_groups' AND cache_key = 'latest' ORDER BY id DESC LIMIT 1").get() as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function getLatestResolveIpSnapshot(groupId: string): SnapshotRow | null {
  const row = getDb().prepare("SELECT * FROM netflow_snapshots WHERE kind = 'resolve_ip' AND cache_key = ? ORDER BY id DESC LIMIT 1").get(groupId) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function storeBridgeStatus(status: NetflowBridgeStatus) {
  return store("bridge_status", "latest", status, { sourceUrl: status.url });
}

export function getLatestBridgeStatus(): (NetflowBridgeStatus & { fetchedAt: string }) | null {
  const row = getDb().prepare("SELECT * FROM netflow_snapshots WHERE kind = 'bridge_status' AND cache_key = 'latest' ORDER BY id DESC LIMIT 1").get() as Record<string, unknown> | undefined;
  if (!row) return null;
  const mapped = mapRow(row);
  const payload = mapped.payload as NetflowBridgeStatus;
  return { ...payload, fetchedAt: mapped.fetchedAt };
}
