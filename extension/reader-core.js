(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.AstranetReaderCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const HEADER_PATTERNS = {
    action: [/^action$/i, /^aksi$/i, /\baction\b/i, /\baksi\b/i],
    requestType: [/^request\s*type$/i, /request\s*type/i, /jenis\s*request/i, /tipe\s*request/i, /^type$/i, /^tipe$/i],
    requester: [/^requester$/i, /^requestor$/i, /requested\s*by/i, /peminta/i, /pemohon/i, /nama\s*pemohon/i],
    ticketNumber: [/ticket\s*(number|no\.?|id|#)/i, /no\.?\s*tiket/i, /nomor\s*tiket/i, /\bticket\s*no\b/i, /\bno\.?\s*ticket\b/i],
    ticketDate: [/ticket\s*date/i, /tanggal\s*tiket/i, /tgl\.?\s*tiket/i, /request\s*date/i, /created\s*(date|on)/i, /^date$/i, /^tanggal$/i],
    stepStatus: [/step[\s_-]*status/i, /status[\s_-]*step/i, /current\s*step/i, /^step$/i, /^status$/i],
  };

  const HEADER_WEIGHT = {
    action: 3,
    requestType: 3,
    requester: 3,
    ticketNumber: 5,
    ticketDate: 3,
    stepStatus: 4,
  };

  function norm(value) {
    return String(value ?? "")
      .replace(/\r\n/g, "\n")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim();
  }

  function visible(el) {
    if (!el) return false;
    try {
      const style = el.ownerDocument?.defaultView?.getComputedStyle?.(el);
      if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    } catch {
      return false;
    }
    try {
      if (typeof el.getClientRects === "function" && el.getClientRects().length) return true;
    } catch {
      return false;
    }
    return el.offsetParent !== false;
  }

  function textOf(el) {
    return norm(el?.innerText || el?.textContent || "");
  }

  function allElements(rootNode, selector) {
    const out = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      try {
        for (const el of Array.from(node.querySelectorAll(selector))) out.push(el);
      } catch {
        return;
      }
      try {
        for (const host of Array.from(node.querySelectorAll("*"))) {
          if (host.shadowRoot) walk(host.shadowRoot);
        }
      } catch {
        return;
      }
    };
    walk(rootNode);
    return out;
  }

  function rowCells(row) {
    return Array.from(row.querySelectorAll("td,th,[role='cell'],[role='gridcell']")).filter((cell) => {
      const owner = cell.closest("tr,[role='row']");
      return owner === row;
    });
  }

  function headerKind(value) {
    const v = norm(value).replace(/[ \t]+/g, " ").toLowerCase();
    if (!v) return null;
    for (const [key, patterns] of Object.entries(HEADER_PATTERNS)) {
      if (patterns.some((re) => re.test(v))) return key;
    }
    return null;
  }

  function headerScore(rows) {
    const kinds = new Set();
    for (const row of rows) {
      for (const cell of rowCells(row)) {
        const kind = headerKind(textOf(cell));
        if (kind) kinds.add(kind);
      }
    }
    const score = Array.from(kinds).reduce((sum, key) => sum + (HEADER_WEIGHT[key] || 0), 0);
    return { score, kinds: Array.from(kinds) };
  }

  function findHeaderRow(rows) {
    let best = null;
    for (const row of rows) {
      const cells = rowCells(row);
      const kinds = new Set();
      for (const cell of cells) {
        const kind = headerKind(textOf(cell));
        if (kind) kinds.add(kind);
      }
      const score = Array.from(kinds).reduce((sum, key) => sum + (HEADER_WEIGHT[key] || 0), 0);
      if (!best || score > best.score) best = { row, cells, score, kinds: Array.from(kinds) };
    }
    return best && best.score >= 10 ? best : null;
  }

  function findTicketNumberInText(text) {
    const v = norm(text);
    const m = v.match(/\b\d{8,20}\b/) || v.match(/\b[A-Z]{0,4}\d{6,20}\b/i);
    return m ? m[0] : null;
  }

  function inferTicketNumberColumn(rows) {
    let best = { index: -1, count: 0 };
    const max = rows.reduce((n, row) => Math.max(n, rowCells(row).length), 0);
    for (let i = 0; i < max; i++) {
      const count = rows.filter((row) => {
        const cells = rowCells(row);
        return cells[i] && !!findTicketNumberInText(textOf(cells[i]));
      }).length;
      if (count > best.count) best = { index: i, count };
    }
    return best.count ? best.index : -1;
  }

  function inferActionColumn(rows, headers) {
    const fromHeader = headers.findIndex((h) => headerKind(h) === "action");
    if (fromHeader >= 0) return fromHeader;
    for (const row of rows) {
      const cells = rowCells(row);
      const ticketIdx = cells.findIndex((cell) => !!findTicketNumberInText(textOf(cell)));
      const idx = cells.findIndex((cell, i) => {
        if (i === ticketIdx) return false;
        if (!cell.querySelector("a,button,[role='button'],[onclick],img,svg,i,span")) return false;
        // action is usually before ticket number
        if (ticketIdx >= 0 && i > ticketIdx) return false;
        const t = textOf(cell);
        return t.length <= 8;
      });
      if (idx >= 0) return idx;
    }
    return -1;
  }

  function columnsFromHeader(header, rows) {
    const headers = header ? header.cells.map((cell) => textOf(cell)) : [];
    const idx = (kind) => headers.findIndex((h) => headerKind(h) === kind);
    const ticketNumber = idx("ticketNumber");
    let action = idx("action");
    if (action < 0 && !header && rows.length) {
      // some Astranet tables omit visible "Action" header; infer from first icon/button cell.
      const first = rowCells(rows[0] || []);
      const maybe = first.findIndex((c) => /action|view|detail|open/i.test(`${c.getAttribute?.('title')||''} ${c.getAttribute?.('class')||''}`) || c.querySelector('a,button,[role="button"],img,svg,i'));
      if (maybe >= 0 && maybe !== ticketNumber) action = maybe;
    }
    return {
      action: action >= 0 ? action : inferActionColumn(rows, headers),
      requestType: idx("requestType"),
      requester: idx("requester"),
      ticketNumber: ticketNumber >= 0 ? ticketNumber : inferTicketNumberColumn(rows),
      ticketDate: idx("ticketDate"),
      stepStatus: idx("stepStatus"),
    };
  }

  function bodyRows(rows, headerRow) {
    const start = headerRow ? rows.indexOf(headerRow) + 1 : 0;
    return rows.slice(start).filter((row) => {
      if (!visible(row)) return false;
      const cells = rowCells(row);
      if (!cells.length) return false;
      if (headerScore([row]).score >= 10) return false;
      const t = textOf(row);
      if (/^(next|prev|previous|page|halaman|total|showing|menampilkan|records?)\b/i.test(t)) return false;
      if (/^\s*(no data|no records|tidak ada data|data kosong|empty)\s*$/i.test(t)) return false;
      return true;
    });
  }

  function findTableCandidates(rootList) {
    const contexts = [];
    for (const doc of rootList) {
      const allRows = allElements(doc, "tr,[role='row']").filter(visible);
      const globalHeader = findHeaderRow(allRows);
      const tables = allElements(doc, "table,[role='table'],[role='grid']").filter(visible);
      for (const table of tables) {
        const rows = allElements(table, "tr,[role='row']").filter((row) => {
          if (!visible(row)) return false;
          const owner = row.closest("table,[role='table'],[role='grid']");
          return owner === table || !owner;
        });
        if (!rows.length) continue;
        const ownHeader = findHeaderRow(rows);
        const header = ownHeader || (globalHeader && globalHeader.kinds.includes("ticketNumber") ? globalHeader : null);
        const dataRows = bodyRows(rows, header?.row || null);
        const columns = columnsFromHeader(header, dataRows);
        const kinds = new Set(header?.kinds || []);
        const inferred = columns.ticketNumber >= 0 && dataRows.some((row) => {
          const cells = rowCells(row);
          return cells[columns.ticketNumber] && findTicketNumberInText(textOf(cells[columns.ticketNumber]));
        });
        const score = (header?.score || 0) + (inferred ? 2 : 0);
        if (score < 10 || columns.ticketNumber < 0) continue;
        const warnings = [];
        if (columns.action < 0) warnings.push("Kolom Action tidak dikenali");
        if (!header) warnings.push("Header berasal dari container lain");
        contexts.push({ doc, table, rows, headerRow: header?.row || null, dataRows, columns, score, kinds: Array.from(kinds), warnings });
      }

      // Fallback for non-table DOMs (Liferay/DataTables variants): use global header row and sibling data rows.
      if (globalHeader && globalHeader.kinds.includes("ticketNumber")) {
        const scope = globalHeader.row.closest("table,[role='table'],[role='grid'],tbody,thead,section,div") || doc.body || doc.documentElement;
        const rows = allElements(scope, "tr,[role='row']").filter((row) => {
          if (!visible(row)) return false;
          const owner = row.closest("table,[role='table'],[role='grid']");
          return !owner || tables.includes(owner) === false ? true : true;
        });
        const dataRows = bodyRows(rows.length ? rows : allRows, globalHeader.row);
        const columns = columnsFromHeader(globalHeader, dataRows);
        const inferred = columns.ticketNumber >= 0 && dataRows.some((row) => {
          const cells = rowCells(row);
          return cells[columns.ticketNumber] && findTicketNumberInText(textOf(cells[columns.ticketNumber]));
        });
        const score = globalHeader.score + (inferred ? 2 : 0);
        if (score >= 10 && columns.ticketNumber >= 0 && dataRows.length) {
          const exists = contexts.some((ctx) => ctx.headerRow === globalHeader.row);
          if (!exists) contexts.push({ doc, table: scope, rows, headerRow: globalHeader.row, dataRows, columns, score, kinds: Array.from(globalHeader.kinds), warnings: ["Header berasal dari container lain"] });
        }
      }
    }
    contexts.sort((a, b) => b.score - a.score);
    return contexts;
  }

  function findInboxTable(rootList) {
    return findTableCandidates(rootList)[0] || null;
  }

  function extractRows(ctx) {
    const tickets = [];
    const rejected = [];
    for (const row of ctx.dataRows) {
      const cells = rowCells(row);
      const value = (key) => (ctx.columns[key] >= 0 ? textOf(cells[ctx.columns[key]]) : "");
      const ticketNumber = findTicketNumberInText(value("ticketNumber")) || findTicketNumberInText(textOf(row));
      if (!ticketNumber) {
        rejected.push({ reason: "Ticket Number tidak ditemukan", text: textOf(row).slice(0, 160) });
        continue;
      }
      tickets.push({
        ticketNumber,
        requestType: value("requestType") || null,
        requester: value("requester") || null,
        ticketDate: value("ticketDate") || null,
        stepStatus: value("stepStatus") || null,
      });
    }
    const seen = new Set();
    return {
      tickets: tickets.filter((t) => {
        if (seen.has(t.ticketNumber)) return false;
        seen.add(t.ticketNumber);
        return true;
      }),
      rejected,
    };
  }

  function findTicketRow(rootList, ticketNumber) {
    const target = norm(ticketNumber);
    for (const ctx of findTableCandidates(rootList)) {
      const extracted = extractRows(ctx);
      const match = extracted.tickets.find((t) => t.ticketNumber === target);
      if (!match) continue;
      const row = ctx.dataRows.find((r) => {
        const cells = rowCells(r);
        const raw = ctx.columns.ticketNumber >= 0 ? textOf(cells[ctx.columns.ticketNumber]) : textOf(r);
        return findTicketNumberInText(raw) === target;
      });
      if (row) return { ctx, row, ticket: match };
    }
    return null;
  }

  function describeContexts(rootList) {
    return findTableCandidates(rootList).map((ctx, index) => ({
      index,
      score: ctx.score,
      kinds: ctx.kinds,
      headers: ctx.headerRow ? rowCells(ctx.headerRow).map((cell) => textOf(cell)) : [],
      rowCount: ctx.dataRows.length,
      columns: ctx.columns,
      warnings: ctx.warnings,
    }));
  }

  return {
    norm,
    visible,
    textOf,
    allElements,
    rowCells,
    headerKind,
    findHeaderRow,
    findTicketNumberInText,
    findTableCandidates,
    findInboxTable,
    extractRows,
    findTicketRow,
    describeContexts,
  };
});
