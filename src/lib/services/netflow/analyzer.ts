import "server-only";

import type { NetflowIpGroup, NetflowResolveIpResult, NetflowResolveIpRow, NetflowStatus } from "@/lib/types/netflow-analyzer";
import { getLatestBridgeStatus, getLatestIpGroupsSnapshot, getLatestResolveIpSnapshot, isFresh, NETFLOW_SNAPSHOT_MAX_AGE_MS } from "./bridge";

export const NETFLOW_BASE_URL = "https://a000s-drnfa01.corp.ai.astra.co.id:8061";
const DEFAULT_TIMEOUT_MS = 7000;

export function netflowCookieFromRequest(): string | undefined {
  return undefined;
}

function nowIso() {
  return new Date().toISOString();
}

function timeoutSignal(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

function looksLikeLogin(html: string, finalUrl: string): boolean {
  const u = finalUrl.toLowerCase();
  const h = html.toLowerCase();
  return (
    u.includes("login") ||
    u.includes("j_security_check") ||
    h.includes("name=\"j_username\"") ||
    h.includes("id=\"username\"") ||
    (h.includes("login") && h.includes("password"))
  );
}

async function safeFetch(url: string, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const { signal, done } = timeoutSignal(timeoutMs);
  try {
    return await fetch(url, {
      signal,
      cache: "no-store",
      redirect: "follow",
      headers: {
        "user-agent": "ASTRA-Asset-Delivery-NetFlow/1.0",
        "accept": "text/html,application/json;q=0.9,*/*;q=0.8",
      },
    });
  } finally {
    done();
  }
}

function statusFromError(message: string, status: NetflowStatus["status"] = "disconnected"): NetflowStatus {
  return {
    ok: false,
    status,
    baseUrl: NETFLOW_BASE_URL,
    reachable: false,
    httpStatus: null,
    message,
    checkedAt: nowIso(),
  };
}

export async function checkNetflowStatus(): Promise<NetflowStatus> {
  let serverStatus: NetflowStatus;
  try {
    const res = await safeFetch(NETFLOW_BASE_URL);
    const contentType = res.headers.get("content-type") || "";
    const body = contentType.includes("text") || contentType.includes("json") ? await res.text() : "";
    const login = looksLikeLogin(body, res.url);

    if (!res.ok) {
      serverStatus = {
        ok: false,
        status: res.status === 401 || res.status === 403 || login ? "login_required" : "error",
        baseUrl: NETFLOW_BASE_URL,
        reachable: true,
        httpStatus: res.status,
        message: res.status === 401 || res.status === 403 || login
          ? "Sesi NetFlow Analyzer belum tersedia. Silakan login terlebih dahulu."
          : `NetFlow Analyzer merespons error (${res.status}).`,
        checkedAt: nowIso(),
      };
    } else if (login) {
      serverStatus = {
        ok: false,
        status: "login_required",
        baseUrl: NETFLOW_BASE_URL,
        reachable: true,
        httpStatus: res.status,
        message: "Sesi NetFlow Analyzer belum tersedia. Silakan login terlebih dahulu.",
        checkedAt: nowIso(),
      };
    } else {
      serverStatus = {
        ok: true,
        status: "connected",
        baseUrl: NETFLOW_BASE_URL,
        reachable: true,
        httpStatus: res.status,
        message: "NetFlow Analyzer dapat diakses.",
        checkedAt: nowIso(),
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    serverStatus = statusFromError(
      /aborted|timeout/i.test(msg)
        ? "Koneksi ke NetFlow Analyzer timeout. Pastikan perangkat terhubung ke Wi-Fi CropAi."
        : "Status Wi-Fi CropAi belum terkonfirmasi. Klik 'Saya terhubung Wi-Fi CropAi' atau kirim status dari extension.",
    );
  }

  const bridge = getLatestBridgeStatus();
  if (!bridge || !isFresh(bridge.fetchedAt, NETFLOW_SNAPSHOT_MAX_AGE_MS)) return serverStatus;

  if (bridge.loginRequired) {
    return {
      ok: false,
      status: "login_required",
      baseUrl: NETFLOW_BASE_URL,
      reachable: true,
      httpStatus: serverStatus.httpStatus ?? null,
      message: "Sesi NetFlow Analyzer belum tersedia di browser. Silakan login terlebih dahulu.",
      checkedAt: bridge.fetchedAt,
    };
  }

  if (bridge.reachable) {
    return {
      ok: true,
      status: "connected",
      baseUrl: NETFLOW_BASE_URL,
      reachable: true,
      httpStatus: serverStatus.httpStatus ?? null,
      message: "NetFlow Analyzer dapat diakses dari browser yang terhubung ke Wi-Fi CropAi.",
      checkedAt: bridge.fetchedAt,
    };
  }

  return serverStatus.reachable ? serverStatus : {
    ok: false,
    status: "disconnected",
    baseUrl: NETFLOW_BASE_URL,
    reachable: false,
    httpStatus: null,
    message: "Status Wi-Fi CropAi belum terkonfirmasi. Klik 'Saya terhubung Wi-Fi CropAi' atau kirim status dari extension.",
    checkedAt: bridge.fetchedAt,
  };
}

function normalizeText(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

export async function searchIpGroups(query: string): Promise<{
  status: NetflowStatus;
  items: NetflowIpGroup[];
  total: number;
  source: "live" | "live_bridge";
  fetchedAt: string;
}> {
  const status = await checkNetflowStatus();
  const snapshot = getLatestIpGroupsSnapshot();
  if (!snapshot || !isFresh(snapshot.fetchedAt)) {
    return {
      status,
      items: [],
      total: 0,
      source: "live_bridge",
      fetchedAt: nowIso(),
    };
  }
  const items = Array.isArray(snapshot.payload) ? (snapshot.payload as NetflowIpGroup[]) : [];
  const q = normalizeText(query).toLowerCase();
  const filtered = q ? items.filter((g) => `${g.name} ${g.id}`.toLowerCase().includes(q)) : items;
  return { status, items: filtered, total: filtered.length, source: "live_bridge", fetchedAt: snapshot.fetchedAt };
}

export async function getIpGroupResolveIp(args: {
  groupId: string;
  groupName?: string | null;
}): Promise<{ status: NetflowStatus; result: NetflowResolveIpResult | null }> {
  const status = await checkNetflowStatus();
  const snapshot = getLatestResolveIpSnapshot(args.groupId);
  if (!snapshot || !isFresh(snapshot.fetchedAt)) {
    return {
      status,
      result: {
        groupId: args.groupId,
        groupName: args.groupName || args.groupId,
        tab: "Source",
        view: "Resolve IP",
        items: [] as NetflowResolveIpRow[],
        total: 0,
        source: "live_bridge",
        fetchedAt: nowIso(),
      },
    };
  }
  const items = Array.isArray(snapshot.payload) ? (snapshot.payload as NetflowResolveIpRow[]) : [];
  return {
    status,
    result: {
      groupId: args.groupId,
      groupName: snapshot.groupName || args.groupName || args.groupId,
      tab: "Source",
      view: "Resolve IP",
      items,
      total: items.length,
      source: "live_bridge",
      fetchedAt: snapshot.fetchedAt,
    },
  };
}
