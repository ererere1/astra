window.NetflowApi = (() => {
  const TIME_FRAME = "hourly";
  const PAGE_SIZE = 50;
  const MAX_PAGES = 100;

  class ApiError extends Error {
    constructor(message, code = "api_error") {
      super(message);
      this.name = "ApiError";
      this.code = code;
    }
  }

  function norm(value) {
    return String(value ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function buildUrl(path, params = {}) {
    const url = new URL(path, location.origin);
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    }
    return url.toString();
  }

  async function request(path, params = {}) {
    const url = buildUrl(path, params);
    let res;
    try {
      res = await fetch(url, {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json, text/plain, */*" },
      });
    } catch {
      throw new ApiError("Gagal menghubungi NetFlow Analyzer dari browser. Periksa koneksi intranet Astra.", "network_error");
    }

    const text = await res.text();
    const login = res.status === 401 || res.status === 403 || /j_security_check|j_username/i.test(text) || /^\s*<html[\s>]/i.test(text);
    if (login) throw new ApiError("Sesi NetFlow Analyzer di browser sudah berakhir. Login ulang lalu coba lagi.", "login_required");
    if (!res.ok) throw new ApiError(`NetFlow Analyzer merespons HTTP ${res.status}.`, "http_error");

    try {
      return JSON.parse(text);
    } catch {
      throw new ApiError("Respons NetFlow Analyzer bukan JSON yang dikenali.", "invalid_response");
    }
  }

  function findArray(value, depth = 0) {
    if (depth > 4 || value === null || value === undefined) return null;
    if (Array.isArray(value)) return value;
    if (typeof value !== "object") return null;
    for (const key of ["traffic", "rows", "items", "list", "data", "result", "groups", "ipGroups", "sourceData", "resolveIPData", "records"]) {
      const found = findArray(value[key], depth + 1);
      if (found) return found;
    }
    return null;
  }

  function findTotal(value, depth = 0) {
    if (depth > 4 || !value || typeof value !== "object") return null;
    for (const key of ["records", "totalCount", "totalRecords", "rowCount", "count"]) {
      const num = Number(value[key]);
      if (Number.isFinite(num) && num >= 0) return num;
    }
    if (Object.prototype.hasOwnProperty.call(value, "total")) {
      const num = Number(value.total);
      if (Number.isFinite(num) && num >= 0) {
        const rows = findArray(value);
        if (rows && rows.length >= PAGE_SIZE && num < rows.length) return num * PAGE_SIZE;
        return num;
      }
    }
    for (const key of ["data", "pagination", "pageInfo", "meta"]) {
      const num = findTotal(value[key], depth + 1);
      if (num !== null) return num;
    }
    return null;
  }

  function pick(row, regex) {
    if (!row || typeof row !== "object") return undefined;
    for (const [key, value] of Object.entries(row)) {
      if (regex.test(key) && value !== null && value !== undefined && norm(value)) return value;
    }
    return undefined;
  }

  function cellsOf(row) {
    if (Array.isArray(row)) return row.map(norm).filter(Boolean);
    if (row && Array.isArray(row.cell)) return row.cell.map(norm).filter(Boolean);
    if (row && typeof row === "object") return Object.values(row).map(norm).filter(Boolean);
    return [];
  }

  function normalizeGroup(row) {
    const cells = cellsOf(row);
    const nameRaw = pick(row, /^(name|groupname|ipgroupname|group|ipgroup|displayname)$/i)
      || cells.find((cell) => /[A-Za-z]/.test(cell) && cell.length >= 3 && !/^(no\.?|action)$/i.test(cell));
    const idRaw = pick(row, /^(deviceid|groupid|ipgroupid|resourceid|id)$/i) || nameRaw;
    const inRaw = pick(row, /^(in|inbound|speedin|speed_in)$/i) || pick(row, /in.*speed|speed.*in/i);
    const outRaw = pick(row, /^(out|outbound|speedout|speed_out)$/i) || pick(row, /out.*speed|speed.*out/i);
    const speeds = cells.filter((cell) => /\d/.test(cell) && /bps/i.test(cell));
    return {
      id: String(idRaw || nameRaw || "").slice(0, 200),
      name: norm(nameRaw).slice(0, 300),
      speedIn: inRaw ? norm(inRaw).slice(0, 100) : speeds[0] ? norm(speeds[0]).slice(0, 100) : null,
      speedOut: outRaw ? norm(outRaw).slice(0, 100) : speeds[1] ? norm(speeds[1]).slice(0, 100) : null,
    };
  }

  function normalizeResolve(row) {
    const cells = cellsOf(row);
    const nameRaw = pick(row, /^(name|ip|ipaddress|hostname|host|resolvedip|sourcename|source)$/i)
      || cells.find((cell) => /[A-Za-z0-9]/.test(cell) && !/^(no\.?|action)$/i.test(cell) && !/^\d+([.,]\d+)?\s*%$/.test(cell));
    const percentRaw = pick(row, /percent|pct|%/i)
      || cells.find((cell) => /^\d+([.,]\d+)?\s*%$/.test(cell));
    const trafficRaw = pick(row, /^(traffic|totaltraffic|bytes|data|volume|inouttraffic)$/i)
      || cells.find((cell) => cell !== norm(nameRaw) && cell !== norm(percentRaw) && /\d/.test(cell) && !/^\d{5,}$/.test(cell));
    return {
      name: norm(nameRaw).slice(0, 300),
      traffic: trafficRaw ? norm(trafficRaw).slice(0, 100) : null,
      trafficPercent: percentRaw ? norm(percentRaw).slice(0, 100) : null,
    };
  }

  function dedupe(items, keyOf) {
    const seen = new Set();
    return items.filter((item) => {
      const key = keyOf(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async function detect() {
    try {
      await request("/client/api/json/v2/dashboard/getDashboardList", { productName: "NFA", isOPM: false });
      return { ok: true, api: true, reachable: true, loginRequired: false, page: "NetFlow Analyzer API", url: location.href };
    } catch (err) {
      if (err instanceof ApiError && err.code === "login_required") {
        return { ok: true, api: true, reachable: true, loginRequired: true, page: "Login NetFlow Analyzer", url: location.href };
      }
      return { ok: false, api: true, reachable: false, loginRequired: false, error: err.message, url: location.href };
    }
  }

  async function searchGroups(query) {
    const q = norm(query);
    const params = {
      TimeFrame: TIME_FRAME,
      advancedFilters: { NFA_Groups: ["IPGroups"] },
    };
    if (q) params.searchFilters = { name: [`~${q}`] };
    const payload = await request("/client/api/json/v2/nfadevice/getIndexIPGroupData", params);
    const rows = findArray(payload) || [];
    const items = dedupe(rows.map(normalizeGroup).filter((item) => item.name), (item) => `${item.id}|${item.name.toLowerCase()}`).slice(0, 1000);
    const filtered = q ? items.filter((item) => `${item.name} ${item.id}`.toLowerCase().includes(q.toLowerCase())) : items;
    const rawKeys = payload && typeof payload === "object" ? Object.keys(payload).slice(0, 30) : [];
    return {
      ok: true,
      items: filtered,
      total: findTotal(payload) ?? filtered.length,
      query: q,
      url: location.href,
      source: "api",
      rawKeys,
      rawCount: rows.length,
      matchedCount: filtered.length,
    };
  }

  async function resolveDeviceId(groupId) {
    const id = norm(groupId);
    if (!id) throw new ApiError("Group ID / DeviceID wajib diisi.", "group_not_found");
    if (/^\d+$/.test(id)) return id;
    const found = await searchGroups(id);
    const match = found.items.find((item) => item.name.toLowerCase() === id.toLowerCase()) || found.items[0];
    if (!match) throw new ApiError(`DeviceID untuk grup "${id}" tidak ditemukan.`, "group_not_found");
    return match.id;
  }

  async function readResolve(args = {}) {
    const deviceId = await resolveDeviceId(args.groupId);
    const all = [];
    let reportedTotal = null;
    let pages = 0;

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const payload = await request("/client/api/json/nfadevice/getSourceData", {
        DeviceID: deviceId,
        pageCount: page,
        rows: PAGE_SIZE,
        IPGroup: true,
        Count: 10,
        Data: "IN",
        IPType: "ALL",
        isLocation: false,
        isNetwork: false,
        ResolveDNS: true,
        TimeFrame: TIME_FRAME,
        tablegridviewtype: "Both",
        expand: true,
      });
      const rows = findArray(payload) || [];
      if (page === 1) reportedTotal = findTotal(payload);
      if (!rows.length) break;
      all.push(...rows.map(normalizeResolve).filter((item) => item.name));
      pages = page;
      if (reportedTotal !== null && all.length >= reportedTotal) break;
    }

    const items = dedupe(all, (item) => `${item.name.toLowerCase()}|${item.traffic || ""}`).slice(0, 5000);
    return {
      ok: true,
      items,
      total: reportedTotal ?? items.length,
      groupId: deviceId,
      groupName: norm(args.groupName) || deviceId,
      pageCount: pages,
      url: location.href,
      source: "api",
    };
  }

  return { ApiError, detect, searchGroups, readResolve };
})();
