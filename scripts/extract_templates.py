#!/usr/bin/env python3
"""Extract BAST template sheets from the source workbook into JSON descriptors.

The descriptors preserve the original Excel layout as closely as possible:
print area, page setup, column widths, row heights, merged cells, per-cell
styles, and embedded images with their exact anchor boxes (converted to px).
They are consumed by the Node document renderer to produce HTML -> PDF.
"""
import json
import os
import shutil
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import date, datetime, time

import openpyxl
from openpyxl.utils import get_column_letter, range_boundaries

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKBOOK = os.environ.get("SOURCE_WORKBOOK", os.path.join(ROOT, "vlookupamb - Copy.xlsx"))
OUT_DIR = os.path.join(ROOT, "storage", "templates")
MEDIA_DIR = os.path.join(ROOT, "storage", "template_media")

EMU_PER_PX = 9525

SHEET_MAP = {
    "user2asset": {"key": "user_to_cist", "label": "BAST User to CIST"},
    "usertouser": {"key": "user_to_user", "label": "BAST User to User"},
    "Sheet2": {"key": "movement_to_cist", "label": "Movement To CIST"},
    "AMB2Aset": {"key": "bast_pengiriman", "label": "BAST Pengiriman"},
}

THEME = {
    0: "FFFFFF",  # lt1 / background 1
    1: "000000",  # dk1 / text 1
    2: "E7E6E6",  # lt2
    3: "44546A",  # dk2
    4: "4472C4",  # accent1
    5: "ED7D31",
    6: "A5A5A5",
    7: "FFC000",
    8: "5B9BD5",
    9: "70AD47",
    10: "0563C1",
    11: "954F72",
}

ROLE_HINTS = {
    "image1.png": ("logo", "Astra logo"),
    "image2.jpg": ("signature", "Signature (FS)"),
    "image6.jpeg": ("signature", "Signature (User / Movement)"),
    "image10.png": ("signature", "Signature (User)"),
    "image12.png": ("signature", "Signature (alternate)"),
    "image17.png": ("signature", "Signature (PIC Warehouse)"),
    "image18.png": ("signature", "Signature (PIC Asset Delivery)"),
    "image4.JPG": ("letterhead", "Letterhead - AstraWorld Semarang"),
    "image5.JPG": ("letterhead", "Letterhead - Astra International Semarang"),
    "image7.JPG": ("letterhead", "Letterhead - Astra International Majapahit"),
    "image9.jpeg": ("letterhead", "Letterhead - UD Trucks Semarang"),
    "image11.JPG": ("letterhead", "Letterhead - UD Trucks"),
    "image13.png": ("letterhead", "Letterhead - Daihatsu Klaten"),
    "image20.png": ("letterhead", "Letterhead - Astra World"),
    "image3.png": ("photo", "Reference image"),
    "image8.jpg": ("photo", "Reference image"),
    "image14.jpeg": ("photo", "Reference image"),
    "image15.jpeg": ("photo", "Reference image"),
    "image16.png": ("photo", "Reference image"),
    "image19.jpeg": ("photo", "Reference image"),
}


def tint(hex_color, amt):
    """Approximate Excel tint (0..1 lighten, negative darken)."""
    if not amt:
        return hex_color
    r, g, b = int(hex_color[0:2], 16), int(hex_color[2:4], 16), int(hex_color[4:6], 16)
    if amt < 0:
        r = int(r * (1 + amt)); g = int(g * (1 + amt)); b = int(b * (1 + amt))
    else:
        r = int(r + (255 - r) * amt); g = int(g + (255 - g) * amt); b = int(b + (255 - b) * amt)
    return f"{max(0,min(255,r)):02X}{max(0,min(255,g)):02X}{max(0,min(255,b)):02X}"


def resolve_color(color):
    if color is None:
        return None
    try:
        if color.type == "rgb" and isinstance(color.rgb, str):
            val = color.rgb
            if len(val) == 8:
                if val[:2] == "00":
                    return None
                return val[2:]
            if len(val) == 6:
                return val
        if color.type == "theme":
            base = THEME.get(int(color.theme), "000000")
            return tint(base, color.tint or 0)
        if color.type == "indexed":
            if int(color.indexed) == 64:
                return "000000"
            from openpyxl.styles.colors import COLOR_INDEX
            idx = int(color.indexed)
            if 0 <= idx < len(COLOR_INDEX):
                val = COLOR_INDEX[idx]
                return val[2:] if len(val) == 8 else val
    except Exception:
        return None
    return None


def col_px(ws, c):
    dim = ws.column_dimensions.get(get_column_letter(c))
    if dim is not None and dim.hidden:
        return 0
    width = dim.width if dim is not None and dim.width else 8.43
    return max(1, round(width * 7 + 5))


def row_px(ws, r):
    dim = ws.row_dimensions.get(r)
    if dim is not None and dim.hidden:
        return 0
    height = dim.height if dim is not None and dim.height else 15
    return height * 96.0 / 72.0


def serialize_value(v):
    if v is None:
        return None
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, time):
        return v.strftime("%H:%M:%S")
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, (int, float, str, bool)):
        return v
    return str(v)


def style_of(cell):
    f = cell.font
    fill = cell.fill
    align = cell.alignment
    b = cell.border
    style = {}
    fd = {}
    if f.name: fd["name"] = f.name
    if f.sz: fd["size"] = float(f.sz)
    if f.bold: fd["bold"] = True
    if f.italic: fd["italic"] = True
    if f.underline: fd["underline"] = True
    fc = resolve_color(f.color)
    if fc: fd["color"] = fc
    if fd: style["font"] = fd
    if fill is not None and fill.fill_type == "solid":
        fg = resolve_color(fill.fgColor)
        if fg and fg.upper() != "FFFFFF":
            style["fill"] = fg
        elif fg:
            style["fill"] = fg
    ad = {}
    if align.horizontal: ad["h"] = align.horizontal
    if align.vertical: ad["v"] = align.vertical
    if align.wrap_text: ad["wrap"] = True
    if align.indent: ad["indent"] = int(align.indent)
    if align.text_rotation: ad["rotate"] = int(align.text_rotation)
    if ad: style["align"] = ad
    bd = {}
    for side in ("left", "right", "top", "bottom"):
        s = getattr(b, side)
        if s is not None and s.style:
            col = resolve_color(s.color) or "000000"
            bd[side] = {"style": s.style, "color": col}
    if bd: style["border"] = bd
    if cell.number_format and cell.number_format != "General":
        style["fmt"] = cell.number_format
    return style


def extract_images(z, ws, sheet_index, minc, minr, maxc, maxr, nat_dims):
    # find drawing target for this worksheet via rels
    ws_rel = None
    for name in z.namelist():
        if name == f"xl/worksheets/_rels/sheet{sheet_index}.xml.rels":
            ws_rel = name
    if not ws_rel:
        return []
    ns = {
        "r": "http://schemas.openxmlformats.org/package/2006/relationships",
    }
    rels = ET.fromstring(z.read(ws_rel))
    drawing = None
    for rel in rels:
        if rel.get("Type", "").endswith("/drawing"):
            drawing = rel.get("Target").replace("../drawings/", "")
    if not drawing:
        return []
    draw_path = "xl/drawings/" + drawing
    draw_rel_path = "xl/drawings/_rels/" + drawing + ".rels"
    if draw_path not in z.namelist():
        return []
    rmap = {}
    if draw_rel_path in z.namelist():
        drels = ET.fromstring(z.read(draw_rel_path))
        for rel in drels:
            rmap[rel.get("Id")] = rel.get("Target")
    nsx = {
        "xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
        "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }
    root = ET.fromstring(z.read(draw_path))
    widths = {c: col_px(ws, c) for c in range(1, max(ws.max_column, maxc) + 2)}
    heights = {r: row_px(ws, r) for r in range(1, max(ws.max_row, maxr) + 2)}

    def sum_w(upto):
        return sum(widths.get(c, 0) for c in range(1, upto + 1))

    def sum_h(upto):
        return sum(heights.get(r, 0) for r in range(1, upto + 1))

    out = []
    for anchor in root:
        frm = anchor.find("xdr:from", nsx)
        if frm is None:
            continue
        fc = int(frm.find("xdr:col", nsx).text)
        fco = int(frm.find("xdr:colOff", nsx).text)
        fr = int(frm.find("xdr:row", nsx).text)
        fro = int(frm.find("xdr:rowOff", nsx).text)
        if not (minc <= fc + 1 <= maxc and minr <= fr + 1 <= maxr):
            continue
        to = anchor.find("xdr:to", nsx)
        if to is not None:
            tc = int(to.find("xdr:col", nsx).text)
            tco = int(to.find("xdr:colOff", nsx).text)
            tr = int(to.find("xdr:row", nsx).text)
            tro = int(to.find("xdr:rowOff", nsx).text)
            x = sum_w(fc) + fco / EMU_PER_PX
            y = sum_h(fr) + fro / EMU_PER_PX
            x2 = sum_w(tc) + tco / EMU_PER_PX
            y2 = sum_h(tr) + tro / EMU_PER_PX
            w, h = x2 - x, y2 - y
        else:
            ext = anchor.find("xdr:ext", nsx)
            if ext is None:
                continue
            x = sum_w(fc) + fco / EMU_PER_PX
            y = sum_h(fr) + fro / EMU_PER_PX
            w = int(ext.get("cx")) / EMU_PER_PX
            h = int(ext.get("cy")) / EMU_PER_PX
        blip = anchor.find(".//a:blip", nsx)
        if blip is None:
            continue
        embed = blip.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
        target = rmap.get(embed)
        if not target:
            continue
        file_name = os.path.basename(target)
        natw, nath = nat_dims.get(file_name, (0, 0))
        out.append({
            "file": file_name,
            "x": round(x, 2), "y": round(y, 2),
            "w": round(w, 2), "h": round(h, 2),
            "cell": f"{get_column_letter(fc+1)}{fr+1}",
            "naturalW": natw, "naturalH": nath,
        })
    return out


def main():
    if not os.path.exists(WORKBOOK):
        print(f"ERROR: workbook not found: {WORKBOOK}", file=sys.stderr)
        sys.exit(1)
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(MEDIA_DIR, exist_ok=True)
    z = zipfile.ZipFile(WORKBOOK)

    media_names = [n for n in z.namelist() if n.startswith("xl/media/")]
    for n in media_names:
        base = os.path.basename(n)
        with open(os.path.join(MEDIA_DIR, base), "wb") as fh:
            fh.write(z.read(n))

    nat_dims = {}
    try:
        from PIL import Image
        for n in media_names:
            base = os.path.basename(n)
            try:
                im = Image.open(os.path.join(MEDIA_DIR, base))
                nat_dims[base] = list(im.size)
            except Exception:
                nat_dims[base] = [0, 0]
    except Exception:
        pass

    wb = openpyxl.load_workbook(WORKBOOK, data_only=False)
    index = []
    for sheet_name, meta in SHEET_MAP.items():
        sheet_index = wb.sheetnames.index(sheet_name) + 1
        ws = wb[sheet_name]
        key = meta["key"]
        if ws.print_area:
            area = ws.print_area.split("!")[-1].replace("$", "")
            minc, minr, maxc, maxr = range_boundaries(area)
        else:
            minc, minr, maxc, maxr = 1, 1, ws.max_column, ws.max_row
        widths = {c: col_px(ws, c) for c in range(minc, maxc + 1)}
        heights = {r: row_px(ws, r) for r in range(minr, maxr + 1)}
        merges = []
        for m in ws.merged_cells.ranges:
            c1, r1, c2, r2 = m.min_col, m.min_row, m.max_col, m.max_row
            if c2 < minc or c1 > maxc or r2 < minr or r1 > maxr:
                continue
            merges.append([max(r1, minr), max(c1, minc), min(r2, maxr), min(c2, maxc)])
        cells = {}
        for r in range(minr, maxr + 1):
            for c in range(minc, maxc + 1):
                cell = ws.cell(r, c)
                val = serialize_value(cell.value)
                style = style_of(cell)
                if val is None and not style:
                    continue
                entry = {}
                if val is not None:
                    entry["v"] = val
                if style:
                    entry["s"] = style
                if entry:
                    cells[f"{r},{c}"] = entry
        images = extract_images(z, ws, sheet_index, minc, minr, maxc, maxr, nat_dims)
        origin_x = sum(col_px(ws, c) for c in range(1, minc))
        origin_y = sum(row_px(ws, r) for r in range(1, minr))
        ps = ws.page_setup
        descriptor = {
            "key": key,
            "sheet": sheet_name,
            "label": meta["label"],
            "printArea": {"minCol": minc, "minRow": minr, "maxCol": maxc, "maxRow": maxr},
            "origin": {"x": round(origin_x, 2), "y": round(origin_y, 2)},
            "page": {
                "orientation": ps.orientation or "portrait",
                "paperSize": ps.paperSize or 9,
                "scale": (ps.scale or 100) / 100.0,
                "fitToWidth": ps.fitToWidth,
                "fitToHeight": ps.fitToHeight,
                "margins": {
                    "left": ws.page_margins.left,
                    "right": ws.page_margins.right,
                    "top": ws.page_margins.top,
                    "bottom": ws.page_margins.bottom,
                    "header": ws.page_margins.header,
                    "footer": ws.page_margins.footer,
                },
            },
            "cols": {str(k): round(v, 2) for k, v in widths.items()},
            "rows": {str(k): round(v, 2) for k, v in heights.items()},
            "merges": sorted(merges),
            "cells": cells,
            "images": images,
        }
        with open(os.path.join(OUT_DIR, key + ".json"), "w", encoding="utf-8") as fh:
            json.dump(descriptor, fh, ensure_ascii=False, separators=(",", ":"))
        index.append({
            "key": key,
            "sheet": sheet_name,
            "label": meta["label"],
            "printArea": descriptor["printArea"],
            "scale": descriptor["page"]["scale"],
            "images": images,
        })
        print(f"extracted {sheet_name} -> {key}.json ({len(cells)} cells, {len(merges)} merges, {len(images)} images)")

    with open(os.path.join(OUT_DIR, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, indent=2)

    manifest = []
    for n in media_names:
        base = os.path.basename(n)
        role, label = ROLE_HINTS.get(base, ("photo", base))
        manifest.append({
            "file": base,
            "role": role,
            "label": label,
            "width": nat_dims.get(base, [0, 0])[0],
            "height": nat_dims.get(base, [0, 0])[1],
        })
    manifest.sort(key=lambda x: x["file"])
    with open(os.path.join(MEDIA_DIR, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)
    print(f"copied {len(media_names)} media files and wrote manifest.json")


if __name__ == "__main__":
    main()
