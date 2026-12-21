const assert = require("node:assert/strict");
const Core = require("../extension/reader-core.js");

class El {
  constructor(tag, attrs = {}, text = "") {
    this.tagName = String(tag).toUpperCase();
    this.attrs = attrs;
    this._text = String(text);
    this.children = [];
    this.parent = null;
    this.shadowRoot = null;
    this.ownerDocument = null;
  }

  append(child) {
    child.parent = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    for (const descendant of child.descendants()) descendant.ownerDocument = this.ownerDocument;
    return child;
  }

  descendants() {
    const out = [];
    for (const child of this.children) {
      out.push(child);
      out.push(...child.descendants());
    }
    return out;
  }

  get textContent() {
    return [this._text, ...this.children.map((c) => c.textContent)].filter(Boolean).join(" ");
  }

  get innerText() {
    return undefined;
  }

  get offsetParent() {
    return {};
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? String(this.attrs[name]) : null;
  }

  getClientRects() {
    return [{}];
  }

  matches(selector) {
    return String(selector).split(",").map((s) => s.trim()).some((part) => {
      if (part.startsWith("[")) {
        const m = part.match(/^\[([^=\]]+)(?:=['"]?([^'"\]]+)['"]?)?\]$/);
        if (!m) return false;
        const value = this.getAttribute(m[1]);
        return value !== null && (m[2] === undefined || value === m[2]);
      }
      return this.tagName === part.toUpperCase();
    });
  }

  querySelectorAll(selector) {
    return this.descendants().filter((el) => el.matches(selector));
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches(selector)) return node;
      node = node.parent;
    }
    return null;
  }
}

function documentWith(children) {
  const doc = new El("document");
  doc.URL = "https://astranet.astra.co.id/group/guest/check-inbox";
  doc.defaultView = { getComputedStyle: () => ({}) };
  const html = new El("html");
  doc.append(html);
  doc.documentElement = html;
  for (const child of children) html.append(child);
  return doc;
}

function cell(tag, text, attrs = {}) {
  return new El(tag, attrs, text);
}

function buildTableDoc() {
  const table = new El("table");
  const header = new El("tr");
  for (const h of ["Action", "Request Type", "Requester", "Ticket Number", "Ticket Date", "Step - Status"]) header.append(cell("th", h));
  table.append(header);
  const row = new El("tr");
  row.append(cell("td", "", {}));
  row.append(cell("td", "Submit Problem"));
  row.append(cell("td", "MUHAMA..."));
  row.append(cell("td", "0107260099695"));
  row.append(cell("td", "16.12.2026"));
  row.append(cell("td", "PIC Action - Assigned"));
  const actionIcon = new El("span", { role: "button", title: "View Detail" });
  row.children[0].append(actionIcon);
  table.append(row);
  const emptyRow = new El("tr");
  emptyRow.append(cell("td", "-"));
  table.append(emptyRow);
  const pagination = new El("tr");
  pagination.append(cell("td", "Next Page"));
  table.append(pagination);
  return documentWith([table]);
}

const doc = buildTableDoc();
const rootList = [doc];
const ctx = Core.findInboxTable(rootList);
assert.ok(ctx, "tabel harus terdeteksi");
assert.equal(ctx.columns.ticketNumber, 3);
assert.equal(ctx.columns.action, 0);
const extracted = Core.extractRows(ctx);
assert.equal(extracted.tickets.length, 1);
assert.deepEqual(extracted.tickets[0], {
  ticketNumber: "0107260099695",
  requestType: "Submit Problem",
  requester: "MUHAMA...",
  ticketDate: "16.12.2026",
  stepStatus: "PIC Action - Assigned",
});
assert.ok(extracted.rejected.length >= 1);

const located = Core.findTicketRow(rootList, "0107260099695");
assert.ok(located);
assert.equal(Core.textOf(located.row).includes("0107260099695"), true);
assert.equal(Core.findTicketRow(rootList, "0000000000000"), null);

const described = Core.describeContexts(rootList);
assert.equal(described.length, 1);
assert.deepEqual(described[0].headers, ["Action", "Request Type", "Requester", "Ticket Number", "Ticket Date", "Step - Status"]);
assert.equal(described[0].rowCount, 2);

const grid = new El("div", { role: "table" });
const gridHeader = new El("div", { role: "row" });
for (const h of ["Action", "Request Type", "Requester", "Ticket Number", "Ticket Date", "Step - Status"]) gridHeader.append(cell("div", h, { role: "cell" }));
grid.append(gridHeader);
const gridRow = new El("div", { role: "row" });
for (const v of ["", "Submit Problem", "MUHAMA...", "0107260099696", "16.12.2026", "PIC Action - Assigned"]) gridRow.append(cell("div", v, { role: "cell" }));
grid.append(gridRow);
const gridDoc = documentWith([grid]);
const gridCtx = Core.findInboxTable([gridDoc]);
assert.ok(gridCtx, "role=table harus terdeteksi");
assert.equal(Core.extractRows(gridCtx).tickets[0].ticketNumber, "0107260099696");

const headerTable = new El("table");
const headerRow = new El("tr");
for (const h of ["Action", "Request Type", "Requester", "Ticket Number", "Ticket Date", "Step - Status"]) headerRow.append(cell("th", h));
headerTable.append(headerRow);
const bodyTable = new El("table");
const bodyRow = new El("tr");
for (const v of ["", "Submit Problem", "MUHAMA...", "0107260099697", "16.12.2026", "PIC Action - Assigned"]) bodyRow.append(cell("td", v));
bodyTable.append(bodyRow);
const splitDoc = documentWith([headerTable, bodyTable]);
const splitCtx = Core.findTableCandidates([splitDoc]).find((c) => c.table === bodyTable);
assert.ok(splitCtx, "body table dengan header terpisah harus terdeteksi");
assert.equal(Core.extractRows(splitCtx).tickets[0].requestType, "Submit Problem");

console.log("Reader core table detection tests passed");
