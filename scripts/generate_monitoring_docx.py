#!/usr/bin/env python3
"""Generate a monitoring DOCX from the official template (format 3).

Replaces field values in the template while preserving layout, and removes
internal instruction text (e.g. "------ ini diisi ...") from the final output.
Optionally exports PDF via LibreOffice (soffice) when --out-pdf is provided.
"""
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document


INSTRUCTION_RE = re.compile(
    r"\s*-{2,}\s*ini\s+(?:diisi|trigernya)[^\n]*",
    re.IGNORECASE,
)


def clean(s: str | None) -> str:
    if s is None:
        return ""
    s = str(s).replace("\r\n", "\n").replace("\r", "\n").replace("\xa0", " ")
    s = INSTRUCTION_RE.sub("", s)
    s = re.sub(r"\s*-{2,}\s*$", "", s, flags=re.MULTILINE)
    # keep internal newlines for note, but normalize spaces per line
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.split("\n")]
    # collapse excessive blank lines
    out: list[str] = []
    for ln in lines:
        if not ln and (not out or not out[-1]):
            continue
        out.append(ln)
    while out and not out[-1]:
        out.pop()
    return "\n".join(out).strip()


def set_paragraph_text_preserve_format(paragraph, text: str) -> None:
    runs = paragraph.runs
    if not runs:
        paragraph.add_run(text)
        return
    runs[0].text = text
    for r in runs[1:]:
        r.text = ""


def replace_labeled_value_in_text(text: str, label: str, value: str, next_labels: list[str]) -> tuple[str, bool]:
    # Match "Label ... : <value>" up to next label or end.
    next_pat = "|".join(r"(?:" + re.escape(n) + r"\s*:)" for n in next_labels)
    if next_pat:
        pat = re.compile(
            r"(" + re.escape(label) + r"\s*:\s*)(.*?)(?=\s*(?:" + next_pat + r")|$)",
            re.IGNORECASE | re.DOTALL,
        )
    else:
        pat = re.compile(r"(" + re.escape(label) + r"\s*:\s*)(.*)$", re.IGNORECASE | re.DOTALL)
    m = pat.search(text)
    if not m:
        return text, False
    return text[: m.start()] + m.group(1) + value + text[m.end():], True


def replace_field_in_paragraph(paragraph, label: str, value: str, next_labels: list[str]) -> bool:
    original = paragraph.text or ""
    new_text, ok = replace_labeled_value_in_text(original, label, value, next_labels)
    if not ok:
        return False
    new_text = INSTRUCTION_RE.sub("", new_text)
    new_text = re.sub(r"[ \t]+", " ", new_text)
    # preserve line breaks already present
    set_paragraph_text_preserve_format(paragraph, new_text)
    return True


def replace_field(doc: Document, labels: list[str], value: str, next_labels: list[str]) -> bool:
    for label in labels:
        for p in doc.paragraphs:
            if label.lower() in (p.text or "").lower() and ":" in (p.text or ""):
                if replace_field_in_paragraph(p, label, value, next_labels):
                    return True
        for t in doc.tables:
            for row in t.rows:
                for cell in row.cells:
                    for p in cell.paragraphs:
                        if label.lower() in (p.text or "").lower() and ":" in (p.text or ""):
                            if replace_field_in_paragraph(p, label, value, next_labels):
                                return True
    return False


def remove_instructions(doc: Document) -> int:
    removed = 0

    def clean_para(p):
        nonlocal removed
        original = p.text or ""
        cleaned = INSTRUCTION_RE.sub("", original)
        cleaned = re.sub(r"[ \t]+", " ", cleaned)
        cleaned = re.sub(r" \n", "\n", cleaned)
        if cleaned != original:
            set_paragraph_text_preserve_format(p, cleaned)
            removed += 1

    for p in doc.paragraphs:
        clean_para(p)
    for t in doc.tables:
        for row in t.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    clean_para(p)
    return removed


def set_note(doc: Document, note: str) -> bool:
    # Prefer the paragraph that is exactly/starts with Note:
    for p in doc.paragraphs:
        txt = (p.text or "").strip().lower()
        if txt == "note:" or txt.startswith("note:"):
            set_paragraph_text_preserve_format(p, "Note:" + ("\n" + note if note else ""))
            return True
    # sometimes note label and body in same paragraph
    for p in doc.paragraphs:
        if "note" in (p.text or "").lower() and ":" in (p.text or ""):
            replace_field_in_paragraph(p, "Note", note, [])
            return True
    return False


def apply_fields(doc: Document, args: argparse.Namespace) -> None:
    problem = clean(args.problem)
    device = clean(args.device_problem)
    tag = clean(args.tag_id)
    serial = clean(args.serial)
    ref = clean(args.reference_ticket)
    user = clean(args.user)
    fs = clean(args.fs_update)
    note = clean(args.note)

    # Order matters: replace in same paragraph by targeting label->next label.
    replace_field(doc, ["Problem"], problem, ["Device Problem", "Tag ID", "Serial", "Refer Tiket Problem", "User", "FS Update", "Note"])
    replace_field(doc, ["Device Problem"], device, ["Tag ID", "Serial", "Refer Tiket Problem", "User", "FS Update", "Note"])
    replace_field(doc, ["Tag ID"], tag, ["Serial", "Refer Tiket Problem", "User", "FS Update", "Note"])
    replace_field(doc, ["Serial"], serial, ["Refer Tiket Problem", "User", "FS Update", "Note"])
    replace_field(doc, ["Refer Tiket Problem", "Refer Tiket"], ref, ["User", "FS Update", "Note"])
    replace_field(doc, ["User"], user, ["FS Update", "Note"])
    replace_field(doc, ["FS Update"], fs, ["Note"])

    if not set_note(doc, note) and note:
        doc.add_paragraph("Note:\n" + note)

    remove_instructions(doc)


def export_pdf(docx_path: Path, out_pdf: Path) -> None:
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise RuntimeError("LibreOffice (soffice) tidak ditemukan untuk konversi PDF")
    out_dir = out_pdf.parent
    with tempfile.TemporaryDirectory() as tmp:
        cmd = [
            soffice, "--headless", "--nologo", "--nofirststartwizard",
            "--convert-to", "pdf", "--outdir", tmp, str(docx_path),
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=90)
        if proc.returncode != 0:
            raise RuntimeError((proc.stderr or proc.stdout or "konversi PDF gagal").strip()[-800:])
        produced = Path(tmp) / (docx_path.stem + ".pdf")
        if not produced.exists():
            raise RuntimeError("File PDF tidak dihasilkan oleh LibreOffice")
        out_dir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(produced), str(out_pdf))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--template", required=True)
    ap.add_argument("--out-docx", required=True)
    ap.add_argument("--out-pdf", default="")
    ap.add_argument("--problem", default="")
    ap.add_argument("--device-problem", default="")
    ap.add_argument("--tag-id", default="")
    ap.add_argument("--serial", default="")
    ap.add_argument("--reference-ticket", default="")
    ap.add_argument("--user", default="")
    ap.add_argument("--fs-update", default="")
    ap.add_argument("--note", default="")
    args = ap.parse_args()

    template = Path(args.template)
    if not template.exists():
        print(f"Template not found: {template}", file=sys.stderr)
        return 2

    doc = Document(str(template))
    apply_fields(doc, args)

    out_docx = Path(args.out_docx)
    out_docx.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_docx))

    if args.out_pdf:
        export_pdf(out_docx, Path(args.out_pdf))

    print(str(out_docx))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
