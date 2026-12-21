window.NetflowReaderCore = (() => {
  const norm = (value) => String(value ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

  function visible(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = el.ownerDocument?.defaultView?.getComputedStyle(el);
    if (!style || style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    const rect = el.getBoundingClientRect?.();
    return !!rect && rect.width > 0 && rect.height > 0;
  }

  function textOf(el) {
    if (!el) return "";
    return norm((el.innerText || el.textContent || "").replace(/\s+/g, " "));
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

  function allElements(doc, selector) {
    return Array.from(doc.querySelectorAll(selector)).filter(visible);
  }

  function rowCells(row) {
    return Array.from(row.querySelectorAll("td,th")).filter(visible).map((cell) => textOf(cell));
  }

  function headerText(table) {
    return textOf(table.querySelector("thead") || table.querySelector("tr") || table);
  }

  function tableRows(table) {
    const body = table.querySelector("tbody") || table;
    return Array.from(body.querySelectorAll("tr")).filter(visible);
  }

  function findTables() {
    const out = [];
    for (const doc of roots()) {
      for (const table of allElements(doc, "table")) {
        const header = headerText(table).toLowerCase();
        const rows = tableRows(table);
        if (!rows.length) continue;
        out.push({ doc, table, header, rows });
      }
    }
    return out;
  }

  function findIpGroupsTable() {
    const candidates = findTables().map((ctx) => {
      let score = 0;
      if (/ip\s*group|group\s*name|speed|in\s*speed|out\s*speed/i.test(ctx.header)) score += 8;
      for (const row of ctx.rows.slice(0, 12)) {
        const cells = rowCells(row).join(" ");
        if (/\bW\d{2,}/i.test(cells)) score += 4;
        if (/\b\d+([.,]\d+)?\s*(mbps|kbps|gbps)\b/i.test(cells)) score += 2;
      }
      return { ...ctx, score };
    }).filter((ctx) => ctx.score > 0);
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  function findResolveTable() {
    const candidates = findTables().map((ctx) => {
      let score = 0;
      const h = ctx.header.toLowerCase();
      if (/%\s*of\s*traffic|traffic/i.test(h)) score += 8;
      if (/\bname\b/i.test(h)) score += 4;
      if (/resolve/i.test(h)) score += 2;
      for (const row of ctx.rows.slice(0, 12)) {
        const cells = rowCells(row).join(" ");
        if (/\.corp\.ai\.astra\.co\.id/i.test(cells)) score += 5;
        if (/\d+([.,]\d+)?\s*(mb|kb|gb|tb|%)|%$/i.test(cells)) score += 2;
      }
      return { ...ctx, score };
    }).filter((ctx) => ctx.score >= 6);
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  function searchInputs() {
    const out = [];
    for (const doc of roots()) {
      for (const input of allElements(doc, "input")) {
        const label = `${input.getAttribute?.("placeholder") || ""} ${input.getAttribute?.("name") || ""} ${input.id || ""} ${textOf(input.closest("label"))}`;
        if (/search|cari|group|nama|name/i.test(label)) out.push({ doc, input, label });
      }
    }
    return out;
  }

  function setSearch(query) {
    const q = norm(query);
    if (!q) return false;
    for (const item of searchInputs()) {
      item.input.focus?.();
      item.input.value = q;
      item.input.dispatchEvent(new item.doc.defaultView.Event("input", { bubbles: true }));
      item.input.dispatchEvent(new item.doc.defaultView.Event("change", { bubbles: true }));
      const keyEvent = new item.doc.defaultView.KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true });
      item.input.dispatchEvent(keyEvent);
      const buttons = allElements(item.doc, "button,input[type=button],input[type=submit],a");
      for (const button of buttons) {
        if (/^(search|cari|go|filter|apply)$/i.test(textOf(button))) {
          button.click();
          break;
        }
      }
      return true;
    }
    return false;
  }

  function parseIpGroups(ctx, query) {
    const q = norm(query).toLowerCase();
    const items = [];
    for (const row of ctx.rows) {
      const cells = rowCells(row).filter((c) => c && !/^(no\.?|action|group name|name)$/i.test(c));
      if (!cells.length) continue;
      const name = cells.find((c) => /[A-Za-z]/.test(c) && c.length >= 3) || cells[0];
      if (!name || /^(ip groups?|interface groups?)$/i.test(name)) continue;
      if (q && !name.toLowerCase().includes(q)) continue;
      const speeds = cells.filter((c) => /\d/.test(c) && /bps/i.test(c));
      const href = row.querySelector?.("a[href]")?.getAttribute("href") || "";
      const idMatch = href.match(/(?:groupId|ipGroupId|group_id|id)[=:]?([A-Za-z0-9_-]+)/i);
      items.push({
        id: idMatch ? idMatch[1] : name,
        name: norm(name).slice(0, 300),
        speedIn: speeds[0] ? norm(speeds[0]).slice(0, 100) : null,
        speedOut: speeds[1] ? norm(speeds[1]).slice(0, 100) : null,
      });
    }
    return items.filter((item, index, arr) => arr.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase()) === index);
  }

  function parseResolve(ctx) {
    const items = [];
    for (const row of ctx.rows) {
      const cells = rowCells(row).filter(Boolean);
      if (!cells.length) continue;
      const name = cells[0];
      if (!name || /^(name|host|hostname|ip address|resolved ip)$/i.test(name)) continue;
      if (!/[A-Za-z0-9]/.test(name)) continue;
      const percent = cells.find((c) => /^\d+([.,]\d+)?\s*%$/.test(c)) || null;
      const traffic = cells.find((c) => c !== name && c !== percent && /\d/.test(c)) || null;
      items.push({
        name: norm(name).slice(0, 300),
        traffic: traffic ? norm(traffic).slice(0, 100) : null,
        trafficPercent: percent ? norm(percent).slice(0, 100) : null,
      });
    }
    return items.filter((item, index, arr) => arr.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase()) === index);
  }

  function detect() {
    const url = location.href;
    const ip = findIpGroupsTable();
    const resolve = findResolveTable();
    const h = norm(document.body?.innerText || "").toLowerCase();
    const loginRequired = /j_security_check|j_username|logout.*login|sign in|username.*password/i.test(h) && !ip && !resolve;
    return {
      ok: true,
      url,
      reachable: true,
      loginRequired,
      page: loginRequired ? "Login" : resolve ? "Source Resolve IP" : ip ? "IP Groups" : "NetFlow Analyzer",
      hasIpGroupsTable: !!ip,
      hasResolveTable: !!resolve,
      ipGroupsCount: ip ? parseIpGroups(ip, "").length : 0,
      resolveCount: resolve ? parseResolve(resolve).length : 0,
    };
  }

  async function waitFor(check, timeoutMs = 8000) {
    const start = Date.now();
    return new Promise((resolve) => {
      const tick = () => {
        const value = check();
        if (value || Date.now() - start >= timeoutMs) return resolve(value || null);
        setTimeout(tick, 300);
      };
      tick();
    });
  }

  async function readGroups(query) {
    setSearch(query);
    const ctx = await waitFor(() => {
      const found = findIpGroupsTable();
      if (!found) return null;
      const items = parseIpGroups(found, query);
      return items.length ? { ctx: found, items } : null;
    });
    if (!ctx) {
      return { ok: false, reason: "ip_groups_not_found", error: "Tabel IP Groups belum terbaca. Buka Inventory → IP Groups lalu klik Refresh." };
    }
    return { ok: true, items: ctx.items, url: location.href, page: "IP Groups" };
  }

  async function readResolve() {
    const ctx = await waitFor(() => {
      const found = findResolveTable();
      if (!found) return null;
      const items = parseResolve(found);
      return items.length ? { ctx: found, items } : null;
    }, 10000);
    if (!ctx) {
      return { ok: false, reason: "resolve_ip_not_found", error: "Tabel Resolve IP belum terbaca. Buka detail grup → Source → Resolve IP lalu klik Refresh." };
    }
    return { ok: true, items: ctx.items, url: location.href, page: "Source Resolve IP" };
  }

  return { norm, textOf, roots, findIpGroupsTable, findResolveTable, parseIpGroups, parseResolve, detect, readGroups, readResolve, setSearch };
})();
