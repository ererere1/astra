const $ = (id) => document.getElementById(id);
const statusEl = $("status");

function setStatus(msg) { statusEl.textContent = msg; }

async function getConfig() {
  const data = await chrome.storage.sync.get(["appUrl", "bridgeKey"]);
  return {
    appUrl: (data.appUrl || "http://localhost:3000").replace(/\/$/, ""),
    bridgeKey: data.bridgeKey || "",
  };
}

async function saveConfig() {
  const appUrl = $("appUrl").value.trim().replace(/\/$/, "") || "http://localhost:3000";
  const bridgeKey = $("bridgeKey").value.trim();
  await chrome.storage.sync.set({ appUrl, bridgeKey });
  setStatus("Konfigurasi disimpan.");
  return { appUrl, bridgeKey };
}

async function load() {
  const cfg = await getConfig();
  $("appUrl").value = cfg.appUrl;
  $("bridgeKey").value = cfg.bridgeKey;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function readPage() {
  const tab = await activeTab();
  if (!tab?.id) throw new Error("Tab aktif tidak ditemukan.");
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const norm = (s) => (s || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
      const textOf = (el) => norm(el?.innerText || el?.textContent || "");
      const isVisible = (el) => !!el && !!(el.offsetParent || el.getClientRects().length);

      // Heuristic: prefer selected/active message pane
      const candidates = [
        document.querySelector('[aria-selected="true"]'),
        document.querySelector('.selected, .active, .is-selected, .is-active'),
        document.querySelector('[role="article"]'),
        document.querySelector('article'),
        document.querySelector('main'),
        document.body,
      ].filter(Boolean);

      // pick the candidate with the most "ticket-like" content
      let best = { score: -1, text: "", subject: "", sender: "" };
      for (const el of candidates) {
        const text = textOf(el);
        if (!text || text.length < 40) continue;
        let score = Math.min(text.length, 5000) / 100;
        if (/tag\s*id/i.test(text)) score += 10;
        if (/refer\s*tiket/i.test(text)) score += 10;
        if (/problem/i.test(text)) score += 5;
        if (/serial/i.test(text)) score += 3;
        if (isVisible(el)) score += 1;
        if (score > best.score) {
          // subject heuristic
          const heading = el.querySelector?.('h1,h2,h3,[role="heading"],.subject,.title');
          best = { score, text, subject: textOf(heading).slice(0, 200), sender: "" };
        }
      }

      // fallback: whole page text
      if (!best.text) best.text = textOf(document.body).slice(0, 20000);
      // try meta-ish sender/subject
      const title = norm(document.title || "");
      if (!best.subject && title && !/astranet/i.test(title)) best.subject = title.slice(0, 200);
      return {
        ok: true,
        url: location.href,
        title: document.title || "",
        subject: best.subject || title || "Astranet Message",
        rawMessage: best.text.slice(0, 20000),
      };
    },
  });
  return result;
}

async function ping() {
  const cfg = await saveConfig();
  setStatus("Menguji koneksi...");
  const res = await fetch(cfg.appUrl + "/api/astranet/ping", {
    headers: { "X-Astranet-Key": cfg.bridgeKey },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  setStatus(data.ok ? "Koneksi OK. Bridge key valid." : "Aplikasi terjangkau, tapi bridge key tidak valid.");
}

async function send() {
  const cfg = await saveConfig();
  if (!cfg.bridgeKey) throw new Error("Bridge key wajib diisi.");
  setStatus("Membaca halaman...");
  let payload;
  const manual = $("manualText").value.trim();
  if (manual) {
    const tab = await activeTab();
    payload = { subject: tab?.title || "Manual Paste", rawMessage: manual, url: tab?.url || "" };
  } else {
    payload = await readPage();
  }
  if (!payload?.rawMessage || payload.rawMessage.length < 20) {
    throw new Error("Konten pesan tidak terbaca. Buka pesan di Astranet atau paste manual.");
  }
  setStatus("Mengirim ke aplikasi lokal...");
  const res = await fetch(cfg.appUrl + "/api/astranet/ingest", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Astranet-Key": cfg.bridgeKey,
    },
    body: JSON.stringify({
      source: "chrome-extension",
      autoExtract: true,
      messages: [{
        externalMessageId: payload.url ? `${payload.url}#${(payload.subject||"").slice(0,80)}` : undefined,
        subject: payload.subject || payload.title || "Astranet Message",
        sender: payload.sender || null,
        receivedAt: null,
        rawMessage: payload.rawMessage,
      }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  setStatus(`Berhasil.\nInserted: ${data.inserted}\nDuplikat: ${data.duplicates}\nExtracted: ${data.extractedCount}\n\nBuka halaman Astranet Inbox di aplikasi untuk review/generate dokumen.`);
}

$("saveBtn").addEventListener("click", () => saveConfig().catch((e) => setStatus("Error: " + e.message)));
$("readBtn").addEventListener("click", async () => {
  try { const r = await readPage(); $("manualText").value = r.rawMessage || ""; setStatus("Konten terbaca. Periksa preview lalu klik Kirim ke App."); }
  catch (e) { setStatus("Error: " + e.message); }
});
$("pingBtn").addEventListener("click", () => ping().catch((e) => setStatus("Error: " + e.message)));
$("sendBtn").addEventListener("click", () => send().catch((e) => setStatus("Error: " + e.message)));

load().catch((e) => setStatus("Error: " + e.message));
