const $ = (id) => document.getElementById(id);
const statusEl = $("inboxStatus");

let tickets = [];
let selectedTicket = null;
let openedDetail = null;
let openedFrameId = null;
let extractedDetail = null;
let ingestResult = null;
let lastDiagnostics = null;

function setInboxStatus(msg, tone = "") {
  statusEl.textContent = msg;
  statusEl.className = `status ${tone}`.trim();
}

function setPageStatus(value) {
  $("pageStatus").textContent = value;
}

function showPanel(which) {
  const netflow = which === "netflow";
  $("inboxPanel").hidden = netflow;
  $("netflowPanel").hidden = !netflow;
  $("tabInbox").classList.toggle("active", !netflow);
  $("tabNetflow").classList.toggle("active", netflow);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function getConfig() {
  const data = await chrome.storage.sync.get(["appUrl", "bridgeKey", "astranetDebug"]);
  return {
    appUrl: (data.appUrl || "http://localhost:3000").replace(/\/$/, ""),
    bridgeKey: data.bridgeKey || "",
    debug: !!data.astranetDebug,
  };
}

async function saveConfig() {
  const appUrl = $("appUrl").value.trim().replace(/\/$/, "") || "http://localhost:3000";
  const bridgeKey = $("bridgeKey").value.trim();
  const debug = !!$("debugToggle")?.checked;
  await chrome.storage.sync.set({ appUrl, bridgeKey, astranetDebug: debug });
  return { appUrl, bridgeKey, debug };
}

async function load() {
  const cfg = await getConfig();
  $("appUrl").value = cfg.appUrl;
  $("bridgeKey").value = cfg.bridgeKey;
  if ($("debugToggle")) $("debugToggle").checked = cfg.debug;
  if ($("extVersion")) $("extVersion").textContent = `Extension v${chrome.runtime.getManifest().version}`;
}

async function findTab(urlPattern) {
  const tabs = await chrome.tabs.query({}) || [];
  return tabs.find((tab) => urlPattern.test(tab.url || "")) || null;
}

async function activeTab() {
  const tab = await findTab(/astranet\.astra\.co\.id/);
  if (!tab?.id) throw new Error("Buka halaman Astranet terlebih dahulu.");
  return tab;
}

async function framesFor(tab) {
  try {
    const frames = await chrome.webNavigation.getAllFrames({ tabId: tab.id });
    if (frames?.length) return frames;
  } catch {
    return [{ frameId: 0, url: tab.url }];
  }
  return [{ frameId: 0, url: tab.url }];
}

function sendToFrame(tabId, frameId, type, payload = {}) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, { type, ...payload }, { frameId }, (result) => {
        const last = chrome.runtime.lastError;
        if (last) return resolve({ ok: false, frameId, transportError: last.message });
        resolve({ ...(result || {}), frameId });
      });
    } catch (err) {
      resolve({ ok: false, frameId, transportError: err instanceof Error ? err.message : String(err) });
    }
  });
}

async function sendToAllFrames(type, payload = {}) {
  const tab = await activeTab();
  const frames = await framesFor(tab);
  const results = await Promise.all(frames.map((frame) => sendToFrame(tab.id, frame.frameId, type, payload)));
  return { tab, frames, results };
}

function aggregateDetect(results) {
  const valid = results.filter((r) => r.ok);
  if (!valid.length) {
    const transport = results.find((r) => r.transportError);
    throw new Error(transport ? `Content script belum aktif: ${transport.transportError}. Reload extension lalu reload halaman Astranet.` : "Content script belum merespons. Reload extension lalu reload halaman Astranet.");
  }
  const modal = valid.find((r) => r.hasDetailModal);
  const table = valid.find((r) => r.hasTicketTable);
  return {
    ok: true,
    isCheckInbox: valid.some((r) => r.isCheckInbox),
    hasTicketTable: !!table,
    hasDetailModal: !!modal,
    pageStatus: modal?.pageStatus || table?.pageStatus || valid[0].pageStatus || "Unknown Page",
    results,
  };
}

function formatDiagnostics(results) {
  return JSON.stringify(results.map((r) => ({
    frameId: r.frameId,
    ok: r.ok,
    reason: r.reason || null,
    error: r.error || r.transportError || null,
    diagnostics: r.diagnostics || null,
  })), null, 2);
}

async function detect() {
  setPageStatus("Memeriksa halaman...");
  const { results } = await sendToAllFrames("ASTRANET_DETECT_PAGE");
  const detected = aggregateDetect(results);
  lastDiagnostics = results;
  setPageStatus(detected.pageStatus);
  return detected;
}

async function runDiagnostics() {
  const { results } = await sendToAllFrames("ASTRANET_DIAGNOSE");
  lastDiagnostics = results;
  $("diagOutput").textContent = formatDiagnostics(results);
  setInboxStatus("Diagnostik selesai. Periksa bagian Diagnostik; cookie/token/bridge key tidak dicatat.", "good");
}

function refreshError(results) {
  if (results.every((r) => r.transportError)) {
    return "Content script belum aktif. Reload extension di chrome://extensions lalu reload halaman Astranet.";
  }
  if (results.some((r) => r.reason === "table_not_loaded")) {
    return "Tabel belum dimuat. Tunggu hingga daftar tiket tampil lalu klik Refresh Tickets.";
  }
  if (results.some((r) => r.diagnostics?.inaccessibleFrameCount > 0 && !r.ok)) {
    return "Frame tabel tidak ditemukan/tidak dapat diakses. Iframe mungkin berasal dari origin lain; periksa Diagnostik.";
  }
  if (results.some((r) => r.reason === "structure_unrecognized")) {
    return "Struktur tabel tidak dikenali. Buka Diagnostik untuk melihat header tabel yang terdeteksi.";
  }
  if (results.some((r) => r.reason === "table_empty")) {
    return "Tidak ada tiket pada tabel Check Inbox. Jika tiket terlihat, tabel mungkin belum selesai dimuat atau berada di frame lain.";
  }
  return "Tabel belum dimuat. Tunggu hingga daftar tiket tampil lalu klik Refresh Tickets.";
}

function renderMeta(ticket) {
  const box = $("ticketMeta");
  if (!ticket) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = [
    ["Ticket Number", ticket.ticketNumber],
    ["Request Type", ticket.requestType],
    ["Requester", ticket.requester],
    ["Ticket Date", ticket.ticketDate],
    ["Step Status", ticket.stepStatus],
  ].map(([label, value]) => `<div><span>${escapeHtml(label)}</span><span>${escapeHtml(value || "-")}</span></div>`).join("");
}

function renderSummary() {
  const box = $("summary");
  if (!extractedDetail && !ingestResult) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const d = extractedDetail || {};
  const asset = ingestResult?.items?.[0]?.extractedData || null;
  const tagId = asset?.tagId || d.tagId || null;
  const serial = asset?.serialNumber || "";
  const match = asset?.assetMatchStatus || d.assetMatchStatus || "not_checked";
  const ref = asset?.referenceTicket || d.ticketNumber || selectedTicket?.ticketNumber || "";
  const candidates = d.tagCandidates || [];
  const tagMessage = tagId
    ? ""
    : candidates.length > 1
      ? `Beberapa kandidat Tag ID ditemukan: ${candidates.join(", ")}. Pilih satu secara manual.`
      : "Tag ID tidak ditemukan pada Problem Description. Silakan periksa data secara manual.";

  box.hidden = false;
  box.innerHTML = `
    <h2>Ringkasan Ekstraksi</h2>
    <div><strong>Problem Description</strong><pre>${escapeHtml(d.problemDescription || "(tidak terbaca)")}</pre></div>
    <div><strong>Tag ID</strong><span>${escapeHtml(tagId || "-")}</span></div>
    <div><strong>Asset Match</strong><span>${escapeHtml(match)}</span></div>
    <div><strong>Serial Number</strong><span>${escapeHtml(serial || "-")}</span></div>
    <div><strong>Refer Tiket Problem</strong><span>${escapeHtml(ref || "-")}</span></div>
    ${tagMessage ? `<p class="muted">${escapeHtml(tagMessage)}</p>` : ""}
  `;
}

function resetExtraction() {
  extractedDetail = null;
  ingestResult = null;
  openedDetail = null;
  openedFrameId = null;
  renderSummary();
}

async function refresh() {
  setInboxStatus("Membaca daftar tiket...");
  const detected = await detect();
  if (!detected.isCheckInbox && !detected.hasTicketTable) {
    throw new Error("Halaman ini bukan Check Inbox. Buka /group/guest/check-inbox.");
  }
  const { results } = await sendToAllFrames("ASTRANET_LIST_TICKETS", { wait: true });
  lastDiagnostics = results;
  const merged = new Map();
  for (const result of results) {
    if (!result.ok || !Array.isArray(result.tickets)) continue;
    for (const ticket of result.tickets) {
      if (ticket?.ticketNumber && !merged.has(ticket.ticketNumber)) merged.set(ticket.ticketNumber, ticket);
    }
  }
  tickets = Array.from(merged.values());
  $("ticketCount").textContent = String(tickets.length);
  const select = $("ticketSelect");
  select.innerHTML = '<option value="">-- Pilih tiket --</option>' + tickets.map((t) => `<option value="${escapeHtml(t.ticketNumber)}">${escapeHtml(t.ticketNumber)} · ${escapeHtml(t.requestType || "")}</option>`).join("");
  if (tickets.length) {
    select.value = tickets[0].ticketNumber;
    selectedTicket = tickets[0];
    renderMeta(selectedTicket);
  } else {
    selectedTicket = null;
    renderMeta(null);
  }
  resetExtraction();
  if (!tickets.length) throw new Error(refreshError(results));
  setInboxStatus(`Jumlah tiket ditemukan: ${tickets.length}. Pilih Ticket Number lalu klik Buka Detail Tiket.`, "good");
}

async function openDetail() {
  if (!selectedTicket) throw new Error("Pilih Ticket Number terlebih dahulu.");
  setInboxStatus(`Mencari baris tiket ${selectedTicket.ticketNumber}...`);
  const located = await sendToAllFrames("ASTRANET_LOCATE_TICKET", { ticketNumber: selectedTicket.ticketNumber });
  lastDiagnostics = located.results;
  const frame = located.results.find((r) => r.ok);
  if (!frame) throw new Error(`Baris Ticket Number ${selectedTicket.ticketNumber} tidak ditemukan pada frame mana pun.`);
  setInboxStatus(`Membuka detail tiket ${selectedTicket.ticketNumber}...`);
  const result = await sendToFrame(located.tab.id, frame.frameId, "ASTRANET_OPEN_DETAIL", { ticketNumber: selectedTicket.ticketNumber });
  if (!result?.ok) throw new Error(result?.error || "Gagal membuka detail tiket.");
  setPageStatus(result.pageStatus || "Ticket Detail Opened");
  resetExtraction();
  openedDetail = result;
  openedFrameId = frame.frameId;
  if (result.warning) {
    setInboxStatus(result.warning, "warn");
  } else {
    setInboxStatus("Modal Complete Problem Information terbuka. Klik Extract Ticket.", "good");
  }
}

async function extract() {
  if (!selectedTicket) throw new Error("Pilih Ticket Number terlebih dahulu.");
  if (!openedDetail) {
    // convenience: user may press Extract directly after selecting ticket
    await openDetail();
  }
  setPageStatus("Reading Ticket Detail");
  setInboxStatus("Mencari modal Complete Problem Information...");
  let frame = null;
  let detectedTab = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const detected = await sendToAllFrames("ASTRANET_DETECT_PAGE");
    lastDiagnostics = detected.results;
    detectedTab = detected.tab;
    const candidates = detected.results.filter((r) => r.ok && r.hasDetailModal);
    frame = candidates.find((r) => r.frameId === openedFrameId) || candidates[0] || null;
    if (frame) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!frame || !detectedTab) throw new Error("Modal Complete Problem Information tidak ditemukan. Pastikan modal detail benar-benar terbuka, lalu klik Extract Ticket lagi.");
  setInboxStatus("Membaca seluruh isi modal...");
  const result = await sendToFrame(detectedTab.id, frame.frameId, "ASTRANET_READ_DETAIL", { ticketNumber: selectedTicket.ticketNumber });
  if (!result?.ok) {
    setPageStatus("Extraction Failed");
    throw new Error(result?.error || "Gagal membaca detail tiket.");
  }
  extractedDetail = result.detail;
  ingestResult = null;
  renderSummary();
  const status = extractedDetail.extractionStatus === "completed" ? "Extraction Completed" : "Extraction Failed";
  setPageStatus(status);
  if (extractedDetail.extractionStatus === "completed") {
    setInboxStatus("Ekstraksi selesai. Periksa ringkasan lalu kirim ke aplikasi lokal.", "good");
  } else {
    const missing = (extractedDetail.missing || []).filter(Boolean);
    const tagMsg = extractedDetail.tagCandidates?.length > 1 ? "Pilih/cek Tag ID manual (lebih dari 1 kandidat)." : (!extractedDetail.tagId ? "Tag ID tidak ditemukan; isi manual jika memang tidak ada." : "");
    setInboxStatus(`Ekstraksi perlu review${missing.length ? `: ${missing.join(", ")}` : ""}. ${tagMsg}`.trim(), "warn");
  }
}

async function ping() {
  const cfg = await saveConfig();
  setInboxStatus("Menguji koneksi...");
  const res = await fetch(cfg.appUrl + "/api/astranet/ping", { headers: { "X-Astranet-Key": cfg.bridgeKey } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  setInboxStatus(data.ok ? "Koneksi OK. Bridge key valid." : "Aplikasi terjangkau, tapi bridge key tidak valid.", data.ok ? "good" : "bad");
}

async function send() {
  const cfg = await saveConfig();
  if (!cfg.bridgeKey) throw new Error("Bridge key wajib diisi.");
  const manual = $("manualText").value.trim();
  if (!extractedDetail && !manual) throw new Error("Extract Ticket terlebih dahulu, atau isi fallback manual.");
  setInboxStatus("Mengirim ke aplikasi lokal...");
  const detail = extractedDetail || {
    ticketNumber: selectedTicket?.ticketNumber || null,
    problemDescription: manual,
    tagId: null,
    tagCandidates: [],
    sections: { generalInformation: {}, contactInformation: {}, assetInformation: {}, problemInformation: { "Problem Description": manual }, additionalInformation: {} },
    missing: [],
    extractionStatus: "needs_review",
  };
  const rawMessage = [
    `Ticket Number: ${detail.ticketNumber || selectedTicket?.ticketNumber || ""}`,
    `Request Type: ${selectedTicket?.requestType || ""}`,
    `Requester: ${selectedTicket?.requester || ""}`,
    `Ticket Date: ${selectedTicket?.ticketDate || ""}`,
    `Step - Status: ${selectedTicket?.stepStatus || ""}`,
    `Problem Description: ${detail.problemDescription || ""}`,
    `Tag ID: ${detail.tagId || ""}`,
    `Note: ${detail.note || ""}`,
  ].filter((line) => !line.endsWith(":")).join("\n");

  const res = await fetch(cfg.appUrl + "/api/astranet/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Astranet-Key": cfg.bridgeKey },
    body: JSON.stringify({
      source: "chrome-extension-inbox-reader",
      autoExtract: true,
      messages: [{
        externalMessageId: `astranet-ticket-${detail.ticketNumber || selectedTicket?.ticketNumber || "manual"}`,
        subject: `Astranet ${detail.ticketNumber || selectedTicket?.ticketNumber || "Ticket"}`,
        sender: selectedTicket?.requester || null,
        receivedAt: selectedTicket?.ticketDate || null,
        rawMessage,
        detail,
        inboxMeta: selectedTicket,
      }],
    }),
  });
  const data = await res.json().catch(() => {});
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  ingestResult = data;
  renderSummary();
  setInboxStatus(`Terkirim. Inserted: ${data.inserted}, updated: ${data.updated ?? 0}, duplikat: ${data.duplicates}.\nBuka Astranet Inbox di aplikasi lokal untuk review dan generate dokumen.`, "good");
}

let netflowGroups = [];
let netflowResolve = [];

function applyNetflowGroup(group) {
  if (!group) return;
  $("nfGroupId").value = group.id || group.name;
  $("nfGroupName").value = group.name;
  netflowResolve = [];
}

function setNetflowStatus(msg, tone = "") {
  const el = $("nfStatus");
  el.textContent = msg;
  el.className = `status ${tone}`.trim();
}

async function activeNetflowTab() {
  const tab = await findTab(/a000s-drnfa01\.corp\.ai\.astra\.co\.id(:8061)?/);
  if (!tab?.id) throw new Error("Buka halaman https://a000s-drnfa01.corp.ai.astra.co.id:8061 terlebih dahulu.");
  return tab;
}

async function sendToNetflowFrames(type, payload = {}) {
  const tab = await activeNetflowTab();
  let frames = [];
  try {
    frames = await chrome.webNavigation.getAllFrames({ tabId: tab.id }) || [];
  } catch {
    frames = [{ frameId: 0, url: tab.url }];
  }
  if (!frames.length) frames = [{ frameId: 0, url: tab.url }];
  const results = await Promise.all(frames.map((frame) => new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tab.id, { type, ...payload }, { frameId: frame.frameId }, (result) => {
        const last = chrome.runtime.lastError;
        resolve(last ? { ok: false, frameId: frame.frameId, error: last.message } : { ...(result || {}), frameId: frame.frameId });
      });
    } catch (err) {
      resolve({ ok: false, frameId: frame.frameId, error: err instanceof Error ? err.message : String(err) });
    }
  })));
  return { tab, results };
}

function netflowError(results, fallback) {
  const transport = results.find((r) => r.error);
  const detail = results.find((r) => r.ok && r.error) || results.find((r) => r.error);
  return detail?.error || transport?.error || fallback;
}

async function netflowApiCall(type, payload = {}) {
  const { results } = await sendToNetflowFrames(type, payload);
  const ok = results.find((r) => r.ok);
  if (!ok) throw new Error(netflowError(results, "Content script NetFlow belum aktif. Reload extension lalu reload halaman."));
  return ok;
}

async function nfDetect() {
  const result = await netflowApiCall("NETFLOW_API_DETECT");
  const label = result.loginRequired
    ? "Login Required • sesi NetFlow Analyzer di browser sudah berakhir"
    : `${result.page || "NetFlow Analyzer API"} • endpoint aktif`;
  let probe = "";
  try {
    const search = await netflowApiCall("NETFLOW_API_SEARCH_GROUPS", { query: $("netflowQuery").value.trim() });
    probe = ` • groups:${search.rawCount ?? (search.items?.length ?? 0)} keys:${(search.rawKeys || []).join(",") || "-"}`;
  } catch (err) {
    probe = ` • probe gagal: ${err?.message || String(err)}`;
  }
  try {
    await nfSendStatus(result);
    setNetflowStatus(`${label} • status terkirim ke aplikasi${probe}`, result.loginRequired ? "warn" : "good");
  } catch (err) {
    setNetflowStatus(`${label} • gagal kirim status: ${err?.message || String(err)}${probe}`, "warn");
  }
}

async function nfReadGroups() {
  const query = $("netflowQuery").value.trim();
  setNetflowStatus("Mengambil IP Groups dari endpoint NetFlow...");
  const result = await netflowApiCall("NETFLOW_API_SEARCH_GROUPS", { query });
  netflowGroups = Array.isArray(result.items) ? result.items.filter((item) => item?.name) : [];
  if (!netflowGroups.length) {
    const raw = result.rawCount ?? "-";
    const keys = (result.rawKeys || []).join(", ") || "-";
    throw new Error(`Tidak ada IP Groups yang cocok dengan query. API rows:${raw} keys:${keys}. Jika angka 0, cek versi extension 0.4.1 dan sesi NetFlow.`);
  }
  $("nfGroupSelect").innerHTML = '<option value="">-- Pilih grup --</option>' + netflowGroups.map((group, index) => `<option value="${index}">${escapeHtml(group.name)} • ${escapeHtml(group.id)}</option>`).join("");
  $("nfGroupSelect").value = "0";
  applyNetflowGroup(netflowGroups[0]);
  setNetflowStatus(`IP Groups dari API: ${netflowGroups.length} grup. Pilih grup lalu Kirim IP Groups.`, "good");
}

async function nfReadResolve() {
  const groupId = $("nfGroupId").value.trim();
  const groupName = $("nfGroupName").value.trim();
  if (!groupId) throw new Error("Isi Group ID / DeviceID terlebih dahulu, atau klik Baca IP Groups.");
  setNetflowStatus("Mengambil Resolve IP dari endpoint NetFlow...");
  const result = await netflowApiCall("NETFLOW_API_READ_RESOLVE", { groupId, groupName });
  netflowResolve = Array.isArray(result.items) ? result.items.filter((item) => item?.name) : [];
  if (!netflowResolve.length) throw new Error("Tidak ada baris Resolve IP dari endpoint NetFlow untuk grup ini.");
  if (!groupName && result.groupName) $("nfGroupName").value = result.groupName;
  const pages = result.pageCount ? ` • ${result.pageCount} halaman` : "";
  setNetflowStatus(`Resolve IP dari API: ${netflowResolve.length} baris${pages}. Klik Kirim Resolve IP.`, "good");
}

async function nfPost(path, payload) {
  const cfg = await saveConfig();
  if (!cfg.bridgeKey) throw new Error("Bridge key wajib diisi.");
  const res = await fetch(cfg.appUrl + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Astranet-Key": cfg.bridgeKey },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function nfSendGroups() {
  if (!netflowGroups.length) throw new Error("Klik Baca IP Groups terlebih dahulu.");
  const { tab } = await activeNetflowTab();
  const data = await nfPost("/api/netflow-analyzer/bridge/groups", {
    query: $("netflowQuery").value.trim(),
    items: netflowGroups,
    sourceUrl: tab.url,
  });
  setNetflowStatus(`Terkirim ${data.count} IP Groups. Buka aplikasi lokal → NetFlow Analyzer → Refresh/Cari.`, "good");
}

async function nfSendResolve() {
  if (!netflowResolve.length) throw new Error("Klik Baca Resolve IP terlebih dahulu.");
  const groupId = $("nfGroupId").value.trim();
  const groupName = $("nfGroupName").value.trim();
  if (!groupId || !groupName) throw new Error("Isi Group ID dan Group Name terlebih dahulu.");
  const { tab } = await activeNetflowTab();
  const data = await nfPost("/api/netflow-analyzer/bridge/resolve-ip", {
    groupId,
    groupName,
    items: netflowResolve,
    sourceUrl: tab.url,
  });
  setNetflowStatus(`Terkirim ${data.count} baris Resolve IP untuk ${groupName}.`, "good");
}

async function nfSendStatus(result = null) {
  const { tab } = await activeNetflowTab();
  const status = result || await netflowApiCall("NETFLOW_API_DETECT");
  await nfPost("/api/netflow-analyzer/bridge/status", {
    url: tab.url,
    reachable: !status.loginRequired,
    loginRequired: !!status.loginRequired,
    page: status.page || "NetFlow Analyzer API",
    checkedAt: new Date().toISOString(),
  });
  return status;
}

function withBusy(fn, onError = setInboxStatus) {
  return async () => {
    try { await fn(); } catch (e) { onError(`Error: ${e?.message || String(e)}`, "bad"); }
  };
}

$("tabInbox").addEventListener("click", () => showPanel("inbox"));
$("tabNetflow").addEventListener("click", () => showPanel("netflow"));
$("nfGroupSelect").addEventListener("change", (e) => {
  if (e.target.value === "") return;
  applyNetflowGroup(netflowGroups[Number(e.target.value)]);
});

$("ticketSelect").addEventListener("change", (e) => {
  selectedTicket = tickets.find((t) => t.ticketNumber === e.target.value) || null;
  renderMeta(selectedTicket);
  resetExtraction();
});
$("saveBtn").addEventListener("click", withBusy(async () => { await saveConfig(); setInboxStatus("Konfigurasi disimpan.", "good"); }));
$("refreshBtn").addEventListener("click", withBusy(refresh));
$("openBtn").addEventListener("click", withBusy(openDetail));
$("extractBtn").addEventListener("click", withBusy(extract));
$("sendBtn").addEventListener("click", withBusy(send));
$("pingBtn").addEventListener("click", withBusy(ping));
$("diagBtn").addEventListener("click", withBusy(runDiagnostics));
$("copyDiagBtn").addEventListener("click", withBusy(async () => {
  if (!lastDiagnostics) await runDiagnostics();
  await navigator.clipboard.writeText(formatDiagnostics(lastDiagnostics));
  setInboxStatus("Diagnostik disalin. Tempel di chat/issue untuk analisis.", "good");
}));
$("nfDetectBtn").addEventListener("click", withBusy(nfDetect, setNetflowStatus));
$("nfStatusBtn").addEventListener("click", withBusy(async () => {
  await nfSendStatus();
  setNetflowStatus("Status bridge terkirim ke aplikasi. Klik Refresh Koneksi di halaman NetFlow Analyzer.", "good");
}, setNetflowStatus));
$("nfGroupsBtn").addEventListener("click", withBusy(nfReadGroups, setNetflowStatus));
$("nfGroupsSendBtn").addEventListener("click", withBusy(nfSendGroups, setNetflowStatus));
$("nfResolveBtn").addEventListener("click", withBusy(nfReadResolve, setNetflowStatus));
$("nfResolveSendBtn").addEventListener("click", withBusy(nfSendResolve, setNetflowStatus));

load().then(async () => {
  const nfTab = await findTab(/a000s-drnfa01\.corp\.ai\.astra\.co\.id(:8061)?/);
  const asTab = await findTab(/astranet\.astra\.co\.id/);
  if (nfTab) {
    showPanel("netflow");
    await nfDetect();
  } else if (asTab) {
    showPanel("inbox");
    await refresh();
  } else {
    showPanel("inbox");
    setInboxStatus("Siap. Buka halaman Astranet Inbox atau NetFlow Analyzer terlebih dahulu.");
  }
}).catch((e) => setInboxStatus(`Error: ${e?.message || String(e)}`, "bad"));
