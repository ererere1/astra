(() => {
  const marker = "__astraAstranetInboxReaderV3";
  if (window[marker]) return;
  window[marker] = true;

  const Core = window.AstranetReaderCore;
  if (!Core) throw new Error("AstranetReaderCore tidak termuat. Reload extension.");

  const norm = Core.norm;
  const visible = Core.visible;
  const textOf = Core.textOf;

  const SECTION_LABELS = {
    generalInformation: {
      heading: ["General Information", "General Informations", "Informasi Umum"],
      fields: ["Ticket Date", "Ticket Number", "Ticket Reference", "Ticket Source", "Applicant Name", "Windows ID", "Organization", "Department Head", "Div. Head", "Division Head"],
    },
    contactInformation: {
      heading: ["Contact Information", "Contact Detail", "Contact Details", "Informasi Kontak"],
      fields: ["Contact Name", "Contact Person", "Contact", "Phone", "Telephone", "Mobile", "Email", "Address", "Company", "Branch"],
    },
    assetInformation: {
      heading: ["Asset Information", "Informasi Aset"],
      fields: ["Tag ID", "Serial Number", "Asset Number", "Host Name", "Device Problem", "Device", "Model", "Asset Description", "Asset Type", "Location"],
    },
    problemInformation: {
      heading: ["Problem Information", "Informasi Problem"],
      fields: ["Problem Area Group", "Problem Area", "Problem Area Detail", "Problem Description", "Attachment Document", "Attachment"],
    },
    additionalInformation: {
      heading: ["Additional Information", "Additional Info", "Informasi Tambahan", "Note", "Notes", "Catatan"],
      fields: ["Note", "Notes", "Catatan", "Additional Information", "Additional Info", "Remark", "Remarks"],
    },
  };

  const ALL_FIELD_LABELS = Array.from(new Set(Object.values(SECTION_LABELS).flatMap((s) => s.fields)))
    .sort((a, b) => b.length - a.length);

  let debugEnabled = false;

  function refreshDebugFlag() {
    try {
      chrome.storage.sync.get("astranetDebug", (data) => { debugEnabled = !!data.astranetDebug; });
    } catch {
      debugEnabled = false;
    }
  }

  function logDiag(label, data) {
    if (debugEnabled) console.info(`[Astranet Inbox Reader] ${label}`, data);
  }

  function roots() {
    const list = [document];
    for (const iframe of Array.from(document.querySelectorAll("iframe"))) {
      try {
        if (iframe.contentDocument && iframe.contentDocument !== document) list.push(iframe.contentDocument);
      } catch {
        continue;
      }
    }
    return list;
  }

  function diagnostics() {
    const rootList = roots();
    const iframeEls = Array.from(document.querySelectorAll("iframe"));
    let inaccessibleFrames = 0;
    for (const iframe of iframeEls) {
      try {
        if (!iframe.contentDocument) inaccessibleFrames++;
      } catch {
        inaccessibleFrames++;
      }
    }
    const contexts = Core.findTableCandidates(rootList);
    const ctx = contexts[0] || null;
    const extracted = ctx ? Core.extractRows(ctx) : { tickets: [], rejected: [] };
    return {
      url: location.href,
      topFrame: window.top === window,
      readyState: document.readyState,
      iframeCount: iframeEls.length,
      accessibleFrames: rootList.map((doc) => doc.URL || location.href),
      inaccessibleFrameCount: inaccessibleFrames,
      tables: Core.describeContexts(rootList),
      rowCount: ctx ? ctx.dataRows.length : 0,
      validRows: extracted.tickets.length,
      rejectedRows: extracted.rejected.slice(0, 10),
      reason: !contexts.length ? "structure_unrecognized" : !extracted.tickets.length ? "table_empty" : null,
    };
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForTickets(timeoutMs = 8000) {
    const started = Date.now();
    const immediate = Core.findInboxTable(roots());
    if (immediate) {
      const extracted = Core.extractRows(immediate);
      if (extracted.tickets.length) return { ctx: immediate, extracted, waited: false };
    }
    return new Promise((resolve) => {
      let done = false;
      const observer = new MutationObserver(check);
      const observed = new Set();
      for (const doc of roots()) {
        const target = doc.documentElement || doc;
        if (!observed.has(target)) {
          observed.add(target);
          try {
            observer.observe(target, { childList: true, subtree: true, attributes: true });
          } catch {
            continue;
          }
        }
      }
      const interval = setInterval(check, 300);
      const timeout = setTimeout(() => finish(null, "table_not_loaded"), timeoutMs);

      function finish(ctx, reason) {
        if (done) return;
        done = true;
        clearInterval(interval);
        clearTimeout(timeout);
        observer.disconnect();
        resolve({ ctx, extracted: ctx ? Core.extractRows(ctx) : { tickets: [], rejected: [] }, waited: true, reason });
      }

      function check() {
        const candidates = Core.findTableCandidates(roots());
        const best = candidates[0];
        if (best) {
          const extracted = Core.extractRows(best);
          if (extracted.tickets.length) return finish(best, null);
        }
        if (Date.now() - started >= timeoutMs) return finish(best || null, best ? "table_empty" : "table_not_loaded");
      }
      check();
    });
  }

  async function listTickets(opts = {}) {
    const diag = diagnostics();
    logDiag("listTickets:start", diag);
    let ctx = Core.findInboxTable(roots());
    let extracted = ctx ? Core.extractRows(ctx) : { tickets: [], rejected: [] };
    let waitReason = null;
    if (opts.wait !== false && extracted.tickets.length === 0) {
      const waited = await waitForTickets(8000);
      ctx = waited.ctx;
      extracted = waited.extracted;
      waitReason = waited.reason;
    }
    if (!ctx) {
      const reason = waitReason === "table_not_loaded" ? "table_not_loaded" : "structure_unrecognized";
      const error = reason === "table_not_loaded"
        ? "Tabel belum dimuat. Tunggu daftar tiket tampil lalu klik Refresh Tickets."
        : "Struktur tabel tidak dikenali. Periksa header Action / Ticket Number.";
      const result = { ok: false, reason, error, diagnostics: diagnostics() };
      logDiag(`listTickets:${reason}`, result);
      return result;
    }
    if (!extracted.tickets.length) {
      const reason = waitReason === "table_not_loaded" ? "table_not_loaded" : "table_empty";
      const error = reason === "table_not_loaded"
        ? "Tabel belum dimuat. Tunggu daftar tiket tampil lalu klik Refresh Tickets."
        : "Tidak ada tiket pada tabel Check Inbox.";
      const result = { ok: false, reason, error, diagnostics: diagnostics() };
      logDiag(`listTickets:${reason}`, result);
      return result;
    }
    const result = { ok: true, tickets: extracted.tickets, diagnostics: diagnostics(), warnings: ctx.warnings };
    logDiag("listTickets:done", result);
    return result;
  }

  function locateTicket(ticketNumber) {
    const found = Core.findTicketRow(roots(), ticketNumber);
    if (!found) return { ok: false, reason: "ticket_not_found", error: `Ticket Number ${norm(ticketNumber)} tidak ditemukan pada tabel.` };
    return { ok: true, ticket: found.ticket, diagnostics: diagnostics() };
  }

  function requireTicketRow(ticketNumber) {
    const found = Core.findTicketRow(roots(), ticketNumber);
    if (!found) throw new Error(`Baris dengan Ticket Number ${norm(ticketNumber)} tidak ditemukan.`);
    return found;
  }

  function findActionTarget(row, ctx) {
    const cells = Core.rowCells(row);
    let cell = ctx.columns.action >= 0 ? cells[ctx.columns.action] : null;
    if (!cell) cell = cells.find((c) => c.querySelector("a,button,[role='button'],[onclick],img,svg,i,span"));
    if (!cell) cell = cells[0] || null;
    if (!cell) throw new Error("Kolom Action tidak ditemukan pada baris tiket.");
    const candidates = Array.from(cell.querySelectorAll("a,button,[role='button'],[onclick],img,svg,i,span,div")).filter((el) => {
      if (!visible(el)) return false;
      const t = `${textOf(el)} ${el.getAttribute?.('title')||''} ${el.getAttribute?.('aria-label')||''}`.trim();
      if (/assign|submit|cancel|approve|reject|delete|hapus|kirim|ubah status/i.test(t)) return false;
      return true;
    });
    const scored = candidates.map((el) => {
      const label = `${textOf(el)} ${el.getAttribute?.("title") || ""} ${el.getAttribute?.("aria-label") || ""} ${el.getAttribute?.("class") || ""} ${el.getAttribute?.("onclick") || ""} ${el.getAttribute?.("href") || ""}`;
      let score = 0;
      if (/detail|view|open|info|lihat|buka|complete problem information/i.test(label)) score += 6;
      if (/fa-(eye|info|search|file|list|search-plus|external-link)|icon|glyph|magnif/i.test(label)) score += 3;
      if (el.tagName === "A" || el.tagName === "BUTTON" || el.getAttribute?.("role") === "button" || el.getAttribute?.("onclick")) score += 3;
      if (el.closest("a,button,[role='button'],[onclick]")) score += 2;
      if (/assign|submit|cancel|approve|reject/i.test(label)) score -= 20;
      return { el, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const target = scored[0]?.el || cell.querySelector("a,button,[role='button'],[onclick],img,svg,i,span") || cell;
    return { cell, target: target.closest("a,button,[role='button'],[onclick]") || target };
  }

  function isTicketDetailModalText(text) {
    const t = norm(text);
    if (!t) return false;
    if (/complete problem information/i.test(t)) return true;
    // fallback: modal has key ticket sections/fields even if title differs
    const hasProblem = /problem description|problem information/i.test(t);
    const hasTicket = /ticket number|ticket date|ticket reference/i.test(t);
    const hasAssetOrGeneral = /asset information|general information|contact information/i.test(t);
    return hasProblem && hasTicket && hasAssetOrGeneral;
  }

  function modalCandidates() {
    const list = [];
    for (const doc of roots()) {
      for (const el of Core.allElements(doc, "[role='dialog'], .modal, .ui-dialog, [class*='modal'], [class*='dialog'], [class*='popup'], [class*='Modal'], [class*='Dialog']")) {
        if (!visible(el)) continue;
        const text = textOf(el);
        let score = 0;
        if (/complete problem information/i.test(text)) score += 20;
        if (isTicketDetailModalText(text)) score += 10;
        if (/general information/i.test(text)) score += 4;
        if (/problem information/i.test(text)) score += 4;
        if (/asset information/i.test(text)) score += 3;
        if (/ticket number/i.test(text)) score += 3;
        if (/problem description/i.test(text)) score += 3;
        // prefer modal-sized containers
        try {
          const rect = el.getBoundingClientRect?.();
          if (rect && rect.width > 200 && rect.height > 120) score += 2;
        } catch {}
        if (score >= 10) list.push({ el, score, doc });
      }
      // last-resort: look for heading/text node that contains title, then climb
      for (const node of Core.allElements(doc, 'h1,h2,h3,h4,h5,div,span,label,p')) {
        if (!visible(node)) continue;
        const t = norm(textOf(node));
        if (!/complete problem information/i.test(t) || t.length > 120) continue;
        const container = node.closest?.("[role='dialog'], .modal, .ui-dialog, [class*='modal'], [class*='dialog'], [class*='popup']") || node.parentElement;
        if (container && visible(container)) list.push({ el: container, score: 25, doc });
      }
    }
    const seen = new Set();
    const uniq = [];
    for (const item of list.sort((a,b)=>b.score-a.score)) {
      if (seen.has(item.el)) continue;
      seen.add(item.el);
      uniq.push(item);
    }
    return uniq;
  }

  function findModal() {
    const candidates = modalCandidates();
    const best = candidates[0];
    if (!best) return null;
    if (isTicketDetailModalText(textOf(best.el))) return best;
    const inner = Core.allElements(best.el, "[role='dialog'], .modal, .ui-dialog, [class*='modal'], [class*='dialog']").filter(visible)
      .map((el) => ({ el, score: isTicketDetailModalText(textOf(el)) ? 30 : 0, doc: best.doc }))
      .sort((a, b) => b.score - a.score)[0];
    return inner && inner.score ? inner : best;
  }

  function waitForModal(timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        const modal = findModal();
        if (modal && isTicketDetailModalText(textOf(modal.el))) return resolve(modal);
        if (Date.now() - started > timeoutMs) return reject(new Error("Modal Complete Problem Information tidak muncul setelah Action icon diklik. Pastikan baris tiket benar dan modal detail terbuka."));
        setTimeout(check, 250);
      };
      check();
    });
  }

  function scrollContainer(modal) {
    const elements = [modal.el, ...Core.allElements(modal.el, "*")].filter(visible);
    const scored = elements.map((el) => {
      const style = el.ownerDocument.defaultView.getComputedStyle(el);
      const overflow = `${style.overflowY || ""} ${style.overflow || ""}`.toLowerCase();
      const extra = el.scrollHeight - el.clientHeight;
      const text = textOf(el);
      let score = 0;
      if (/auto|scroll|overlay/.test(overflow) && extra > 8) score += 20;
      if (extra > 8) score += Math.min(extra / 100, 10);
      if (/asset information/i.test(text) || /problem information/i.test(text)) score += 5;
      if (el === modal.el) score -= 2;
      if (el === el.ownerDocument.body || el === el.ownerDocument.documentElement) score -= 50;
      return { el, score, extra };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0] && scored[0].extra > 8 ? scored[0].el : null;
  }

  function sectionHeadingKey(line) {
    const value = norm(line).replace(/[:：]\s*$/, "").toLowerCase();
    for (const [key, def] of Object.entries(SECTION_LABELS)) {
      if (def.heading.some((h) => h.toLowerCase() === value)) return key;
    }
    return null;
  }

  function fieldLabel(line) {
    for (const label of ALL_FIELD_LABELS) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const m = norm(line).match(new RegExp(`^\\s*${escaped}\\s*[:：]?\\s*(.*)$`, "i"));
      if (m) return { label, value: norm(m[1]) };
    }
    return null;
  }

  function parseModalText(text) {
    const sections = Object.fromEntries(Object.keys(SECTION_LABELS).map((key) => [key, {}]));
    const extras = [];
    let currentSection = null;
    let currentField = null;
    for (const rawLine of norm(text).split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const heading = sectionHeadingKey(line);
      if (heading) {
        currentSection = heading;
        currentField = null;
        continue;
      }
      const labeled = fieldLabel(line);
      if (labeled) {
        if (!currentSection) currentSection = "generalInformation";
        currentField = labeled.label;
        sections[currentSection][labeled.label] = labeled.value;
        continue;
      }
      if (currentSection && currentField) {
        const prev = sections[currentSection][currentField] || "";
        sections[currentSection][currentField] = prev ? `${prev}\n${line}` : line;
        continue;
      }
      if (currentSection) extras.push(line);
    }
    return { sections, extras };
  }

  function cleanField(value) {
    return norm(value).replace(/\n{3,}/g, "\n\n").trim() || null;
  }

  function findTagCandidates(text) {
    if (!text) return [];
    const found = Array.from(text.matchAll(/(?:#\s*)?\b([A-Z]{1,5}\d{6,})\b/gi)).map((m) => m[1].toUpperCase());
    return Array.from(new Set(found));
  }

  function buildDetail(modal, ticketNumber, mergedText) {
    const text = mergedText || textOf(modal.el);
    const parsed = parseModalText(text);
    const general = parsed.sections.generalInformation || {};
    const asset = parsed.sections.assetInformation || {};
    const problem = parsed.sections.problemInformation || {};
    const additional = parsed.sections.additionalInformation || {};
    const problemDescription = cleanField(problem["Problem Description"]);
    const detectedTicketNumber = cleanField(general["Ticket Number"]);
    const detailTicketNumber = detectedTicketNumber || norm(ticketNumber) || null;
    const tagCandidates = findTagCandidates(problemDescription);
    const tagId = tagCandidates.length === 1 ? tagCandidates[0] : null;
    const missing = [];
    if (!problemDescription) missing.push("Problem Description");
    if (!detailTicketNumber) missing.push("Ticket Number");
    if (!tagId) missing.push(tagCandidates.length ? "Tag ID Selected" : "Tag ID");

    return {
      title: text.split("\n")[0] || "Complete Problem Information",
      sourceUrl: modal.doc?.URL || location.href,
      sections: parsed.sections,
      extras: parsed.extras,
      rawText: text,
      problemDescription,
      ticketNumber: detailTicketNumber,
      detectedTicketNumber,
      tagId,
      tagCandidates,
      tagSelectionRequired: tagCandidates.length > 1,
      assetInformation: asset,
      note: cleanField(additional.Note || additional.Notes || additional.Catatan || additional["Additional Information"] || additional["Additional Info"]),
      missing,
      extractionStatus: missing.length ? "needs_review" : "completed",
    };
  }

  function dispatchClickSequence(target) {
    const doc = target.ownerDocument || document;
    const win = doc.defaultView || window;
    const rect = typeof target.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
    const opts = { bubbles: true, cancelable: true, view: win, clientX: rect.left + Math.max(1, rect.width / 2), clientY: rect.top + Math.max(1, rect.height / 2), button: 0, buttons: 1 };
    try { target.scrollIntoView?.({ block: 'center', inline: 'center' }); } catch {}
    for (const type of ['pointerover','mouseover','pointerdown','mousedown','pointerup','mouseup','click']) {
      try {
        const Ctor = type.startsWith('pointer') && win.PointerEvent ? win.PointerEvent : win.MouseEvent;
        target.dispatchEvent(new Ctor(type, opts));
      } catch {
        try { target.dispatchEvent(new win.MouseEvent(type, opts)); } catch {}
      }
    }
    try { if (typeof target.focus === 'function') target.focus(); } catch {}
    try { if (typeof target.click === 'function') target.click(); } catch {}
  }

  async function openTicketDetail(ticketNumber) {
    const found = requireTicketRow(ticketNumber);
    const action = findActionTarget(found.row, found.ctx);
    const candidates = [action.target, action.target.closest?.('a,button,[role="button"],[onclick]'), action.cell, ...Array.from(action.cell.querySelectorAll('a,button,[role="button"],[onclick],img,svg,i,span'))].filter(Boolean);
    const seen = new Set();
    let clicked = null;
    for (const el of candidates) {
      if (seen.has(el)) continue;
      seen.add(el);
      dispatchClickSequence(el);
      clicked = el;
      // some UIs need a short pause before trying next candidate
      await sleep(120);
      const modal = findModal();
      if (modal && /complete problem information/i.test(textOf(modal.el))) {
        return {
          ok: true,
          pageStatus: 'Ticket Detail Opened',
          ticketNumber: norm(ticketNumber),
          modalTitle: textOf(modal.el).split('\n')[0] || 'Complete Problem Information',
          clicked: (el.tagName || '').toLowerCase(),
        };
      }
    }
    // modal may render in another frame (top frame) while row is in iframe; wait a bit locally then report.
    try {
      const modal = await waitForModal(4000);
      return {
        ok: true,
        pageStatus: 'Ticket Detail Opened',
        ticketNumber: norm(ticketNumber),
        modalTitle: textOf(modal.el).split('\n')[0] || 'Complete Problem Information',
        clicked: (clicked?.tagName || '').toLowerCase(),
      };
    } catch {
      return {
        ok: true,
        pageStatus: 'Action Clicked',
        ticketNumber: norm(ticketNumber),
        modalTitle: null,
        clicked: (clicked?.tagName || '').toLowerCase(),
        warning: 'Action icon sudah diklik, tetapi modal belum terdeteksi di frame ini. Coba Extract Ticket; popup akan mencari modal di semua frame.',
      };
    }
  }

  async function readTicketDetail(ticketNumber) {
    let modal = findModal();
    if (!modal) {
      // allow time for modal to render in same frame after click
      try { modal = await waitForModal(4000); } catch {}
    }
    if (!modal || !isTicketDetailModalText(textOf(modal.el))) {
      throw new Error("Modal Complete Problem Information belum terbuka. Klik 'Buka Detail Tiket' terlebih dahulu.");
    }
    const scroller = scrollContainer(modal);
    const originalScroll = scroller ? scroller.scrollTop : 0;
    const mergedLines = [];
    const seen = new Set();
    const merge = () => {
      for (const line of textOf(modal.el).split("\n")) {
        const key = norm(line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        mergedLines.push(key);
      }
    };

    merge();
    if (scroller) {
      const step = Math.max(160, Math.floor(scroller.clientHeight * 0.7));
      for (let top = 0; top <= scroller.scrollHeight + step; top += step) {
        scroller.scrollTop = Math.min(top, scroller.scrollHeight);
        await sleep(250);
        merge();
        if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) break;
      }
      await sleep(300);
      merge();
      scroller.scrollTop = originalScroll;
    }

    const detail = buildDetail(modal, ticketNumber, mergedLines.join("\n"));
    const target = norm(ticketNumber);
    if (target && detail.detectedTicketNumber && detail.detectedTicketNumber !== target) {
      throw new Error(`Modal menampilkan Ticket Number ${detail.detectedTicketNumber}, bukan ${target}. Tiket yang salah jangan diekstrak.`);
    }
    detail.scrolled = !!scroller;
    detail.scrollRestored = !!scroller;
    return { ok: true, pageStatus: "Reading Ticket Detail", detail };
  }

  function detectPage() {
    const ctx = Core.findInboxTable(roots());
    const modal = findModal();
    const isCheckInbox = /\/group\/guest\/check-inbox(?:\?|$)/i.test(location.href) || !!ctx;
    return {
      ok: true,
      url: location.href,
      isCheckInbox,
      hasTicketTable: !!ctx,
      hasDetailModal: !!modal,
      pageStatus: modal && /complete problem information/i.test(textOf(modal.el)) ? "Ticket Detail Opened" : isCheckInbox ? "Check Inbox Detected" : "Unknown Page",
      diagnostics: diagnostics(),
    };
  }

  async function handle(message) {
    switch (message?.type) {
      case "ASTRANET_DETECT_PAGE":
        return detectPage();
      case "ASTRANET_DIAGNOSE":
        return { ok: true, diagnostics: diagnostics() };
      case "ASTRANET_LIST_TICKETS":
        return await listTickets({ wait: message.wait !== false });
      case "ASTRANET_LOCATE_TICKET":
        return locateTicket(message.ticketNumber);
      case "ASTRANET_OPEN_DETAIL":
        return await openTicketDetail(message.ticketNumber);
      case "ASTRANET_READ_DETAIL":
        return await readTicketDetail(message.ticketNumber);
      default:
        return { ok: false, error: `Unknown action: ${message?.type || ""}` };
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handle(message).then(sendResponse).catch((err) => {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    });
    return true;
  });

  refreshDebugFlag();
  try {
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.astranetDebug) debugEnabled = !!changes.astranetDebug.newValue;
    });
  } catch {
    logDiag("storage_unavailable", null);
  }
})();
