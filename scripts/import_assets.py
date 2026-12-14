#!/usr/bin/env python3
"""Streaming importer for the `data` sheet of the source workbook.

Reads the workbook with openpyxl in read-only mode and loads it into a staging
table in SQLite, then upserts into the live `assets` table in a single
transaction. The previous asset rows are never deleted, so documents that
reference an asset keep working even if a later workbook omits it.

Usage:
  python scripts/import_assets.py --workbook "vlookupamb - Copy.xlsx" \
      --db data/astra.db [--job-id 1]
"""
import argparse
import json
import os
import sqlite3
import sys
from datetime import date, datetime, time

import openpyxl

REQUIRED_HEADERS = {
    1: "Tag Id",
    2: "Full Serial Number",
    3: "Email",
    6: "Asset No.",
    8: "Asset description",
    11: "Serial no.",
}

ASSET_COLUMNS = [
    "uid", "tag_id", "full_serial_number", "email", "company_code", "business_area",
    "asset_number", "sub_number", "asset_description", "asset_description_group",
    "asset_description_full", "serial_number", "hostname", "inventory_number",
    "cost_center", "responsible_cost_center", "asset_type", "room", "warranty_end",
    "raw_data",
]

COLUMN_INDEX = {
    "tag_id": 1, "full_serial_number": 2, "email": 3, "company_code": 4,
    "business_area": 5, "asset_number": 6, "sub_number": 7, "asset_description": 8,
    "asset_description_group": 9, "asset_description_full": 10, "serial_number": 11,
    "hostname": 12, "inventory_number": 13, "cost_center": 14,
    "responsible_cost_center": 15, "asset_type": 16, "room": 17, "warranty_end": 48,
}


def clean(v):
    if v is None:
        return None
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, time):
        return v.strftime("%H:%M:%S")
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, (int, float)):
        return v
    s = str(v)
    return s if s.strip() != "" else None


def update_job(conn, job_id, **fields):
    if job_id is None:
        return
    cols = ", ".join(f"{k}=?" for k in fields)
    conn.execute(f"UPDATE import_jobs SET {cols} WHERE id=?", list(fields.values()) + [job_id])
    conn.commit()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workbook", required=True)
    ap.add_argument("--db", required=True)
    ap.add_argument("--job-id", type=int, default=None)
    ap.add_argument("--sheet", default="data")
    args = ap.parse_args()

    if not os.path.exists(args.workbook):
        print(json.dumps({"ok": False, "error": f"Workbook not found: {args.workbook}"}))
        sys.exit(1)

    os.makedirs(os.path.dirname(os.path.abspath(args.db)), exist_ok=True)
    conn = sqlite3.connect(args.db, timeout=60)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")

    job_id = args.job_id
    if job_id is None:
        cur = conn.execute(
            "INSERT INTO import_jobs (filename, status, started_at) VALUES (?, 'running', datetime('now'))",
            (os.path.basename(args.workbook),),
        )
        job_id = cur.lastrowid
        conn.commit()
    else:
        update_job(conn, job_id, status="running", started_at=datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"))

    try:
        wb = openpyxl.load_workbook(args.workbook, read_only=True, data_only=True)
        if args.sheet not in wb.sheetnames:
            raise ValueError(f"Sheet '{args.sheet}' not found. Sheets: {', '.join(wb.sheetnames)}")
        ws = wb[args.sheet]

        # Validate headers
        headers = {}
        for col in range(1, ws.max_column + 1):
            v = ws.cell(1, col).value
            headers[col] = str(v).strip() if v is not None else ""
        for col, expected in REQUIRED_HEADERS.items():
            actual = headers.get(col, "")
            if actual != expected:
                raise ValueError(f"Header validation failed at column {col}: expected '{expected}', found '{actual}'")
        total_rows = max(0, (ws.max_row or 1) - 1)
        update_job(conn, job_id, total_rows=total_rows, processed_rows=0, message="Reading workbook...")

        # Fresh staging table
        conn.execute("DROP TABLE IF EXISTS assets_staging")
        conn.execute(
            """
            CREATE TABLE assets_staging (
              uid TEXT PRIMARY KEY, tag_id TEXT, full_serial_number TEXT, email TEXT,
              company_code TEXT, business_area TEXT, asset_number TEXT, sub_number TEXT,
              asset_description TEXT, asset_description_group TEXT, asset_description_full TEXT,
              serial_number TEXT, hostname TEXT, inventory_number TEXT, cost_center TEXT,
              responsible_cost_center TEXT, asset_type TEXT, room TEXT, warranty_end TEXT,
              raw_data TEXT
            )
            """
        )
        conn.commit()

        header_labels = []
        seen = {}
        for col in range(1, ws.max_column + 1):
            label = headers.get(col) or f"Column {col}"
            seen[label] = seen.get(label, 0) + 1
            if seen[label] > 1:
                label = f"{label} ({col})"
            header_labels.append(label)

        insert_sql = (
            "INSERT OR REPLACE INTO assets_staging ("
            + ", ".join(ASSET_COLUMNS)
            + ") VALUES ("
            + ", ".join(["?"] * len(ASSET_COLUMNS))
            + ")"
        )

        batch = []
        processed = 0
        error_rows = 0
        excel_row = 1
        for row in ws.iter_rows(min_row=2, max_col=ws.max_column, values_only=True):
            excel_row += 1
            processed += 1
            try:
                raw = {}
                for i, val in enumerate(row):
                    raw[header_labels[i] if i < len(header_labels) else f"Column {i+1}"] = clean(val)
                values = []
                for name in ASSET_COLUMNS:
                    if name == "uid":
                        tag = clean(row[0]) if len(row) > 0 else None
                        values.append(str(tag) if tag not in (None, "") else f"ROW:{excel_row}")
                    elif name == "raw_data":
                        values.append(json.dumps(raw, ensure_ascii=False))
                    elif name in COLUMN_INDEX:
                        idx = COLUMN_INDEX[name] - 1
                        values.append(clean(row[idx]) if idx < len(row) else None)
                    else:
                        values.append(None)
                # Convert non-string scalars into text for the staging columns
                values = [str(v) if isinstance(v, (int, float)) else v for v in values]
                batch.append(values)
            except Exception:
                error_rows += 1
            if len(batch) >= 1000:
                conn.executemany(insert_sql, batch)
                conn.commit()
                batch.clear()
                update_job(conn, job_id, processed_rows=processed, error_rows=error_rows,
                           message=f"Imported {processed}/{total_rows} rows...")
        if batch:
            conn.executemany(insert_sql, batch)
            conn.commit()

        update_job(conn, job_id, processed_rows=processed, message="Validating staged data...")
        staged = conn.execute("SELECT COUNT(*) FROM assets_staging").fetchone()[0]
        updated = conn.execute(
            "SELECT COUNT(*) FROM assets_staging s JOIN assets a ON a.uid = s.uid"
        ).fetchone()[0]
        inserted = max(0, staged - updated)

        if staged == 0:
            raise ValueError("No asset rows were staged; the workbook appears to be empty.")

        update_job(conn, job_id, message="Merging into live asset database...")
        conn.execute("BEGIN IMMEDIATE")
        col_list = ", ".join(ASSET_COLUMNS)
        set_clause = ", ".join(
            f"{c}=excluded.{c}" for c in ASSET_COLUMNS if c not in ("uid",)
        )
        conn.execute(
            f"INSERT INTO assets ({col_list}) SELECT {col_list} FROM assets_staging WHERE true "
            f"ON CONFLICT(uid) DO UPDATE SET {set_clause}, updated_at=datetime('now')"
        )
        conn.execute("DROP TABLE assets_staging")
        conn.commit()

        update_job(
            conn, job_id,
            status="completed",
            processed_rows=processed,
            inserted_rows=inserted,
            updated_rows=updated,
            skipped_rows=0,
            error_rows=error_rows,
            finished_at=datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
            message=f"Completed: {inserted} new, {updated} updated, {error_rows} errors.",
        )
        print(json.dumps({
            "ok": True, "jobId": job_id, "total": processed, "staged": staged,
            "inserted": inserted, "updated": updated, "errors": error_rows,
        }))
    except Exception as exc:
        try:
            conn.execute("DROP TABLE IF EXISTS assets_staging")
        except Exception:
            pass
        conn.commit()
        update_job(
            conn, job_id, status="failed",
            finished_at=datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S"),
            message=f"Failed: {exc}",
        )
        print(json.dumps({"ok": False, "jobId": job_id, "error": str(exc)}))
        sys.exit(1)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
