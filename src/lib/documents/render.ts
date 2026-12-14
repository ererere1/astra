import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "../db";
import { templateByKey, type TemplateDefinition } from "./templates";
import type { DocumentAsset, RenderSlot, TicketInput } from "./types";

type CellStyle = {
  font?: { name?: string; size?: number; bold?: boolean; italic?: boolean; underline?: boolean; color?: string };
  fill?: string;
  align?: { h?: string; v?: string; wrap?: boolean; indent?: number; rotate?: number };
  border?: Record<string, { style: string; color: string }>;
  fmt?: string;
};

type Cell = { v?: string | number | boolean; s?: CellStyle };

type Descriptor = {
  key: string;
  sheet: string;
  label: string;
  printArea: { minCol: number; minRow: number; maxCol: number; maxRow: number };
  origin: { x: number; y: number };
  page: {
    orientation: string;
    paperSize: number;
    scale: number;
    margins: { left: number; right: number; top: number; bottom: number; header: number; footer: number };
  };
  cols: Record<string, number>;
  rows: Record<string, number>;
  merges: number[][];
  cells: Record<string, Cell>;
  images: Array<{ file: string; x: number; y: number; w: number; h: number; cell: string; naturalW: number; naturalH: number }>;
};

const descriptorCache = new Map<string, Descriptor>();
const fontCache: Record<string, string> = {};

function loadDescriptor(key: string): Descriptor {
  const cached = descriptorCache.get(key);
  if (cached) return cached;
  const file = path.join(projectRoot(), "storage", "templates", `${key}.json`);
  const descriptor = JSON.parse(fs.readFileSync(file, "utf-8")) as Descriptor;
  descriptorCache.set(key, descriptor);
  return descriptor;
}

export function clearDescriptorCache() {
  descriptorCache.clear();
}

function colNum(letter: string): number {
  let n = 0;
  for (const ch of letter.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function esc(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatValue(value: unknown, fmt?: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const str = String(value);
  if (str.startsWith("=")) return "";
  if (!fmt) return str;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) return str;
  const y = m[1];
  const mo = Number(m[2]);
  const d = m[3];
  let f = fmt.replace(/\[\$-\w+\]/g, "").replace(/\\/g, "").replace(/;@.*$/, "").replace(/;.*$/, "");
  if (!/[ymd]/i.test(f)) return str;
  return f.replace(/yyyy|yy|mmm|mm|m|dd|d/gi, (token) => {
    const t = token.toLowerCase();
    if (t === "yyyy") return y;
    if (t === "yy") return y.slice(2);
    if (t === "mmm") return MONTHS[mo - 1] || "";
    if (t === "mm") return String(mo).padStart(2, "0");
    if (t === "m") return String(mo);
    if (t === "dd") return d;
    if (t === "d") return String(Number(d));
    return token;
  });
}

function fontFamily(name?: string): string {
  if (!name) return "'Carlito', 'Calibri', 'Liberation Sans', Arial, sans-serif";
  if (/calibri/i.test(name)) return "'Carlito', 'Calibri', 'Liberation Sans', Arial, sans-serif";
  if (/arial/i.test(name)) return "'Liberation Sans', Arial, 'Carlito', sans-serif";
  return `'${name}', 'Carlito', 'Liberation Sans', Arial, sans-serif`;
}

function borderCss(style: string, color: string): string {
  const c = `#${color}`;
  switch (style) {
    case "medium":
      return `2px solid ${c}`;
    case "thick":
      return `3px solid ${c}`;
    case "double":
      return `3px double ${c}`;
    case "dashed":
      return `1px dashed ${c}`;
    case "dotted":
      return `1px dotted ${c}`;
    case "hair":
      return `1px solid ${c}`;
    default:
      return `1px solid ${c}`;
  }
}

function cellCss(style: CellStyle | undefined): string {
  if (!style) return "";
  const parts: string[] = [];
  if (style.font) {
    const f = style.font;
    if (f.size) parts.push(`font-size:${(f.size * 96) / 72}px`);
    parts.push(`font-family:${fontFamily(f.name)}`);
    if (f.bold) parts.push("font-weight:700");
    if (f.italic) parts.push("font-style:italic");
    if (f.underline) parts.push("text-decoration:underline");
    if (f.color) parts.push(`color:#${f.color}`);
  }
  if (style.fill) parts.push(`background:#${style.fill}`);
  if (style.border) {
    for (const side of ["left", "right", "top", "bottom"]) {
      const b = style.border[side];
      if (b) parts.push(`border-${side}:${borderCss(b.style, b.color)}`);
    }
  }
  return parts.join(";");
}

function alignCss(style: CellStyle | undefined): string {
  const a = style?.align;
  const h = a?.h;
  const v = a?.v;
  const just = h === "center" ? "center" : h === "right" ? "flex-end" : h === "justify" ? "space-between" : "flex-start";
  const align = v === "top" ? "flex-start" : v === "bottom" ? "flex-end" : "center";
  return `justify-content:${just};align-items:${align};text-align:${h || "left"};`;
}

function hasBorder(style?: CellStyle): boolean {
  return Boolean(style?.border && Object.keys(style.border).length > 0);
}

function buildOverrides(
  template: TemplateDefinition,
  ticket: TicketInput,
  allAssets: DocumentAsset[],
  pageAssets: DocumentAsset[],
  pageStart: number,
): Record<string, string | null> {
  const overrides: Record<string, string | null> = {};
  const columns = Object.values(template.columns).filter(Boolean) as string[];
  const dataCols = Array.from(new Set(columns.map(colNum)));
  for (let r = template.dataStartRow; r <= template.dataEndRow; r++) {
    for (const c of dataCols) overrides[`${r},${c}`] = null;
    if (template.repeatTicketColumn) overrides[`${r},${colNum(template.repeatTicketColumn)}`] = null;
    if (template.repeatRequesterColumn) overrides[`${r},${colNum(template.repeatRequesterColumn)}`] = null;
  }

  for (const [cell, prop] of Object.entries(template.cellMap)) {
    const match = /^([A-Z]+)(\d+)$/.exec(cell)!;
    const col = colNum(match[1]);
    const row = Number(match[2]);
    const raw = (ticket as unknown as Record<string, unknown>)[prop];
    overrides[`${row},${col}`] = raw === null || raw === undefined ? null : String(raw);
  }

  pageAssets.forEach((asset, index) => {
    const row = template.dataStartRow + index;
    const put = (letter: string | undefined, value: string | null | undefined) => {
      if (!letter) return;
      overrides[`${row},${colNum(letter)}`] = value ?? null;
    };
    const cols = template.columns;
    if (cols.no) put(cols.no, String(pageStart + index + 1));
    if (cols.requester) put(cols.requester, ticket.requester || "");
    if (cols.assetNumber) put(cols.assetNumber, asset.asset_number || "");
    if (cols.serial) put(cols.serial, asset.full_serial_number || asset.serial_number || "");
    if (cols.tagId) put(cols.tagId, asset.tag_id || "");
    if (cols.description) put(cols.description, asset.asset_description || "");
    if (cols.user) put(cols.user, asset.user_name || asset.email || "");
    if (cols.category) put(cols.category, asset.category_device || "");
    if (cols.completeness) put(cols.completeness, asset.completeness || "");
  });

  if (template.repeatTicketColumn) {
    for (let i = 0; i < pageAssets.length; i++) {
      const r = template.dataStartRow + i;
      overrides[`${r},${colNum(template.repeatTicketColumn)}`] = ticket.ticket_number;
    }
  }
  if (template.repeatRequesterColumn) {
    for (let i = 0; i < pageAssets.length; i++) {
      const r = template.dataStartRow + i;
      overrides[`${r},${colNum(template.repeatRequesterColumn)}`] = ticket.requester || "";
    }
  }

  if (template.key === "movement_to_cist" && allAssets.length > 0) {
    overrides["6,7"] = allAssets[0].warranty_end || null;
  }

  return overrides;
}

function renderSheet(
  descriptor: Descriptor,
  template: TemplateDefinition,
  ticket: TicketInput,
  allAssets: DocumentAsset[],
  pageAssets: DocumentAsset[],
  pageStart: number,
  renderMaxRow: number,
  slots: RenderSlot[],
  isLast: boolean,
): string {
  const { minCol, maxCol, minRow } = descriptor.printArea;
  const cols: number[] = [];
  for (let c = minCol; c <= maxCol; c++) cols.push(descriptor.cols[String(c)] ?? 0);
  const rows: number[] = [];
  for (let r = minRow; r <= renderMaxRow; r++) rows.push(descriptor.rows[String(r)] ?? 0);

  const colX: number[] = [];
  let acc = 0;
  for (const w of cols) {
    colX.push(acc);
    acc += w;
  }
  const totalW = acc;
  const rowY: number[] = [];
  acc = 0;
  for (const h of rows) {
    rowY.push(acc);
    acc += h;
  }
  const totalH = acc;

  const overrides = buildOverrides(template, ticket, allAssets, pageAssets, pageStart);

  // merge map
  const covered = new Set<string>();
  const anchors = new Map<string, { r1: number; c1: number; r2: number; c2: number }>();
  for (const [r1, c1, r2, c2] of descriptor.merges) {
    const rr1 = Math.max(r1, minRow);
    const cc1 = Math.max(c1, minCol);
    const rr2 = Math.min(r2, renderMaxRow);
    const cc2 = Math.min(c2, maxCol);
    if (rr1 > rr2 || cc1 > cc2) continue;
    anchors.set(`${rr1},${cc1}`, { r1: rr1, c1: cc1, r2: rr2, c2: cc2 });
    for (let r = rr1; r <= rr2; r++) {
      for (let c = cc1; c <= cc2; c++) {
        if (r !== rr1 || c !== cc1) covered.add(`${r},${c}`);
      }
    }
  }

  const effectiveText = (key: string): string => {
    const anchor = anchors.get(key);
    const sourceKey = anchor ? key : key;
    const cell = descriptor.cells[sourceKey] ?? {};
    const rawValue = Object.prototype.hasOwnProperty.call(overrides, sourceKey) ? overrides[sourceKey] : cell.v;
    return formatValue(rawValue, cell.s?.fmt);
  };
  const coveredAnchor = new Map<string, { key: string; c1: number; c2: number; text: string }>();
  for (const [anchorKey, span] of anchors) {
    const text = effectiveText(anchorKey);
    for (let r = span.r1; r <= span.r2; r++) {
      for (let c = span.c1; c <= span.c2; c++) {
        coveredAnchor.set(`${r},${c}`, { key: anchorKey, c1: span.c1, c2: span.c2, text });
      }
    }
  }
  const cellDivs: string[] = [];
  for (let r = minRow; r <= renderMaxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = `${r},${c}`;
      if (covered.has(key)) continue;
      const anchor = anchors.get(key);
      const r2 = anchor ? anchor.r2 : r;
      const c2 = anchor ? anchor.c2 : c;
      const cell = descriptor.cells[key] ?? {};
      const style = cell.s;
      const rawValue = Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : cell.v;
      const text = formatValue(rawValue, style?.fmt);
      const x = colX[c - minCol];
      const y = rowY[r - minRow];
      let w = 0;
      for (let cc = c; cc <= c2; cc++) w += descriptor.cols[String(cc)] ?? 0;
      let h = 0;
      for (let rr = r; rr <= r2; rr++) h += descriptor.rows[String(rr)] ?? 0;
      const wrap = Boolean(style?.align?.wrap);
      let spillW = w;
      if (!wrap && text.length > 0) {
        let blockerX = totalW;
        for (let cc = c2 + 1; cc <= maxCol; cc++) {
          const key2 = `${r},${cc}`;
          const info = coveredAnchor.get(key2);
          if (info) {
            if (info.c1 <= c2) continue;
            if (info.text.length > 0) {
              blockerX = colX[Math.max(0, info.c1 - minCol)];
              break;
            }
            cc = info.c2;
            continue;
          }
          if (effectiveText(key2).length > 0) {
            blockerX = colX[cc - minCol];
            break;
          }
        }
        spillW = Math.max(w, blockerX - x);
      }
      const canSpill = spillW > w;
      const css = [
        `left:${x}px`,
        `top:${y}px`,
        `width:${w}px`,
        `height:${h}px`,
        "position:absolute",
        "box-sizing:border-box",
        "display:flex",
        "line-height:1.12",
        "padding:0 2px",
        cellCss(style),
        alignCss(style),
        wrap ? "white-space:pre-wrap;word-break:break-word" : "white-space:nowrap",
        wrap ? "overflow:hidden" : "overflow:visible",
        canSpill ? "z-index:3" : "",
      ]
        .filter(Boolean)
        .join(";");
      const hAlign = style?.align?.h || "left";
      const innerStyle = wrap
        ? ""
        : `display:block;flex:0 0 auto;white-space:nowrap;overflow:hidden;text-align:${hAlign};width:${Math.max(0, spillW - 4)}px;`;
      const inner = text ? `<span style="${innerStyle}">${esc(text)}</span>` : "";
      cellDivs.push(`<div class="c" style="${css}">${inner}</div>`);
    }
  }

  const imageDivs: string[] = [];
  for (const slot of slots) {
    if (!slot.filePath) continue;
    const relX = slot.x - descriptor.origin.x;
    const relY = slot.y - descriptor.origin.y;
    if (relY >= totalH) continue;
    if (!isLast && relY > rowY[Math.max(0, template.dataEndRow - minRow)]) continue;
    let abs = path.isAbsolute(slot.filePath) ? slot.filePath : path.join(projectRoot(), slot.filePath);
    if (!fs.existsSync(abs)) continue;
    const ext = path.extname(abs).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "application/octet-stream";
    const b64 = fs.readFileSync(abs).toString("base64");
    const blend = slot.kind === "signature" ? "mix-blend-mode:multiply;" : "";
    imageDivs.push(
      `<img class="img" src="data:${mime};base64,${b64}" style="position:absolute;left:${relX}px;top:${relY}px;width:${slot.w}px;height:${slot.h}px;object-fit:contain;z-index:5;${blend}" alt="" />`,
    );
  }

  return `<div class="sheet" style="width:${totalW}px;height:${totalH}px">${cellDivs.join("")}${imageDivs.join("")}</div>`;
}

function fontFaceCss(): string {
  const dir = path.join(projectRoot(), "public", "fonts");
  const files: Array<[string, string, string]> = [
    ["Carlito", "normal", "Carlito-Regular.ttf"],
    ["Carlito", "700", "Carlito-Bold.ttf"],
    ["Carlito", "italic", "Carlito-Italic.ttf"],
    ["Carlito", "700italic", "Carlito-BoldItalic.ttf"],
  ];
  const rules: string[] = [];
  for (const [family, weight, file] of files) {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) continue;
    if (!fontCache[file]) fontCache[file] = fs.readFileSync(full).toString("base64");
    const style = weight.includes("italic") ? "italic" : "normal";
    const w = weight.replace("italic", "") || "400";
    rules.push(
      `@font-face{font-family:'${family}';font-style:${style};font-weight:${w};src:url(data:font/ttf;base64,${fontCache[file]}) format('truetype');}`,
    );
  }
  return rules.join("\n");
}

export function renderDocumentHtml(
  templateKey: string,
  ticket: TicketInput,
  assets: DocumentAsset[],
  slots: RenderSlot[],
): { html: string; pageCount: number } {
  const template = templateByKey(templateKey);
  if (!template) throw new Error(`Unknown template: ${templateKey}`);
  const descriptor = loadDescriptor(templateKey);
  const capacity = template.dataEndRow - template.dataStartRow + 1;
  const chunks: DocumentAsset[][] = [];
  if (assets.length === 0) chunks.push([]);
  else for (let i = 0; i < assets.length; i += capacity) chunks.push(assets.slice(i, i + capacity));

  const margin = descriptor.page.margins;
  const mm = (inch: number) => (inch * 25.4).toFixed(2);
  const pageCss = `width:210mm;height:297mm;position:relative;overflow:hidden;background:#fff;`;
  const pages: string[] = [];
  let start = 0;
  chunks.forEach((chunk, index) => {
    const isLast = index === chunks.length - 1;
    const renderMaxRow = isLast ? descriptor.printArea.maxRow : template.dataEndRow;
    const sheet = renderSheet(
      descriptor, template, ticket, assets, chunk, start, renderMaxRow, slots, isLast,
    );
    const scale = descriptor.page.scale;
    const breakCss = isLast ? "" : "page-break-after:always;";
    pages.push(
      `<section class="page" style="${pageCss}${breakCss}">` +
        `<div class="sheet-wrap" style="position:absolute;left:${mm(margin.left)}mm;top:${mm(margin.top)}mm;transform:scale(${scale});transform-origin:top left;">${sheet}</div>` +
      `</section>`,
    );
    start += chunk.length;
  });

  const html = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8" />
<title>${esc(ticket.ticket_number)} - ${esc(template.label)}</title>
<style>
${fontFaceCss()}
@page { size: A4 ${descriptor.page.orientation}; margin: 0; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin:0; padding:0; background:#fff; }
body { font-family:'Carlito','Calibri','Liberation Sans',Arial,sans-serif; color:#000; }
.page { ${pageCss} }
.c { color:#000; }
img { image-rendering:auto; }
</style></head>
<body>${pages.join("")}</body></html>`;
  return { html, pageCount: pages.length };
}
