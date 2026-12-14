#!/usr/bin/env python3
"""Remove the (near-white) background from signature images.

Light pixels are turned transparent so a signature can be placed over a
document without showing a visible box, while dark ink and colored strokes are
kept intact.

Two modes:

  # Process every signature-role image referenced by the database
  python scripts/remove_signature_bg.py --db data/astra.db

  # Process a single image into a PNG file (used by the upload endpoint)
  python scripts/remove_signature_bg.py --file in.jpg --out out.png --force

Originals are copied to storage/signatures/originals before being replaced.
"""
import argparse
import json
import shutil
import sqlite3
import sys
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent

# Pixels at least this bright count as background; below INK they are full ink.
BG_LEVEL = 235
INK_LEVEL = 60
# Alpha below this value is snapped to fully transparent to clean up noise.
MIN_ALPHA = 20
# An image with this fraction of translucent pixels is assumed already done.
TRANSPARENT_RATIO = 0.01


def alpha_curve(value: int) -> int:
    span = BG_LEVEL - INK_LEVEL
    alpha = (BG_LEVEL - value) * 255 / span
    if alpha <= 0:
        return 0
    if alpha >= 255:
        return 255
    return int(round(alpha))


_LUT_CLEAN = [
    0 if alpha_curve(v) < MIN_ALPHA else alpha_curve(v)
    for v in range(256)
]


def remove_background(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    r, g, b, a = rgba.split()
    # The darkest channel is low for any colored ink, high for white/gray paper.
    min_channel = ImageChops.darker(ImageChops.darker(r, g), b)
    alpha = min_channel.point(_LUT_CLEAN)
    alpha = ImageChops.multiply(a, alpha)
    return Image.merge("RGBA", (r, g, b, alpha))


def already_transparent(image: Image.Image) -> bool:
    a = image.convert("RGBA").getchannel("A")
    hist = a.histogram()
    total = image.width * image.height
    if total == 0:
        return False
    return sum(hist[:250]) > total * TRANSPARENT_RATIO


def is_transparent(src: Path) -> bool:
    with Image.open(src) as im:
        return already_transparent(im)


def process_image(src: Path, out: Path) -> tuple[int, int]:
    with Image.open(src) as im:
        processed = remove_background(im)
        width, height = processed.size
    out.parent.mkdir(parents=True, exist_ok=True)
    processed.save(out, "PNG", optimize=True)
    return width, height


def backup(src: Path, backup_dir: Path) -> None:
    if src.parent == backup_dir:
        return
    backup_dir.mkdir(parents=True, exist_ok=True)
    dest = backup_dir / src.name
    if not dest.exists():
        shutil.copy2(src, dest)


def rel_to_root(path: Path) -> str:
    return path.resolve().relative_to(ROOT).as_posix()


def resolve(path_value: str) -> Path:
    p = Path(path_value)
    return p if p.is_absolute() else ROOT / p


def process_db(db_path: Path, force: bool) -> int:
    backup_dir = ROOT / "storage" / "signatures" / "originals"
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        "SELECT id, file_path FROM signatures WHERE signature_role = 'signature'"
    ).fetchall()

    processed: dict[str, str] = {}
    changed = 0
    for row in rows:
        src = resolve(row["file_path"])
        if not src.exists():
            print(f"skip (missing): {row['file_path']}", file=sys.stderr)
            continue
        key = str(src.resolve())
        if key in processed:
            new_rel = processed[key]
        elif not force and is_transparent(src):
            print(f"skip (already transparent): {src.name}", file=sys.stderr)
            processed[key] = row["file_path"]
            continue
        else:
            out = src.with_suffix(".png")
            backup(src, backup_dir)
            width, height = process_image(src, out)
            new_rel = rel_to_root(out)
            processed[key] = new_rel
            conn.execute(
                "UPDATE signatures SET file_path = ?, mime_type = 'image/png', width = ?, height = ? "
                "WHERE file_path = ?",
                (new_rel, width, height, row["file_path"]),
            )
            if out.resolve() != src.resolve() and src.exists():
                src.unlink()
            changed += 1
            print(f"processed: {src.name} -> {out.name} ({width}x{height})")
        conn.execute(
            "UPDATE signatures SET file_path = ? WHERE id = ? AND file_path <> ?",
            (new_rel, row["id"], new_rel),
        )

    conn.commit()
    conn.close()
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(description="Remove signature image backgrounds")
    parser.add_argument("--db", help="SQLite database to update signature-role rows")
    parser.add_argument("--file", help="Single input image")
    parser.add_argument("--out", help="Output PNG for --file mode")
    parser.add_argument("--force", action="store_true", help="Reprocess even if already transparent")
    args = parser.parse_args()

    if args.file:
        src = resolve(args.file)
        if not src.exists():
            print(json.dumps({"error": f"not found: {src}"}))
            return 1
        out = resolve(args.out) if args.out else src.with_suffix(".png")
        if not args.force and is_transparent(src):
            print(json.dumps({"out": str(out), "skipped": True}))
            return 0
        width, height = process_image(src, out)
        print(json.dumps({"out": str(out), "width": width, "height": height}))
        return 0

    if args.db:
        changed = process_db(resolve(args.db), args.force)
        print(json.dumps({"updated": changed}))
        return 0

    parser.error("provide --db or --file")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
