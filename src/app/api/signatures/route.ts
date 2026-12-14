import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiAdmin } from "@/lib/api";
import { projectRoot } from "@/lib/db";
import { listSignatures, listSlots } from "@/lib/services/signatures";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLES = ["signature", "logo", "letterhead"] as const;
const EXT_BY_MIME: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
};

function pythonBinary(): string {
  const venv = path.join(projectRoot(), ".venv", "bin", "python");
  return fs.existsSync(venv) ? venv : "python3";
}

function stripBackground(input: string, output: string): { width: number | null; height: number | null } | null {
  try {
    const script = path.join(projectRoot(), "scripts", "remove_signature_bg.py");
    const res = spawnSync(pythonBinary(), [script, "--file", input, "--out", output, "--force"], {
      encoding: "utf-8",
      timeout: 30000,
    });
    if (res.status !== 0 || !fs.existsSync(output)) return null;
    const line = (res.stdout || "").trim().split("\n").pop() || "";
    const data = JSON.parse(line) as { width?: number; height?: number };
    return { width: data.width ?? null, height: data.height ?? null };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  try {
    requireApiAdmin(req);
    const url = new URL(req.url);
    const template = url.searchParams.get("template") || undefined;
    return Response.json({ signatures: listSignatures(), slots: listSlots(template) });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireApiAdmin(req);
    const form = await req.formData();
    const file = form.get("file");
    const name = String(form.get("name") || "").trim();
    const role = String(form.get("role") || "signature").trim();
    if (!(file instanceof File)) return Response.json({ error: "File gambar wajib diunggah" }, { status: 400 });
    if (!name) return Response.json({ error: "Nama tanda tangan wajib diisi" }, { status: 400 });
    if (!ROLES.includes(role as (typeof ROLES)[number])) {
      return Response.json({ error: "Jenis tidak valid" }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) return Response.json({ error: "Ukuran maksimal 5 MB" }, { status: 400 });
    const mime = file.type || "";
    const ext = EXT_BY_MIME[mime] || path.extname(file.name || "").toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
      return Response.json({ error: "Format gambar harus PNG, JPG, atau WEBP" }, { status: 400 });
    }
    const dir = path.join(projectRoot(), "storage", "signatures", "uploads");
    fs.mkdirSync(dir, { recursive: true });
    const key = crypto.randomUUID();
    const uploadedAbs = path.join(dir, `${key}${ext}`);
    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(uploadedAbs, buffer);

    let finalAbs = uploadedAbs;
    let finalMime = mime || "image/png";
    let width: number | null = null;
    let height: number | null = null;
    if (role === "signature") {
      const processedAbs = path.join(dir, `${key}.png`);
      const result = stripBackground(uploadedAbs, processedAbs);
      if (result) {
        if (processedAbs !== uploadedAbs && fs.existsSync(uploadedAbs)) fs.unlinkSync(uploadedAbs);
        finalAbs = processedAbs;
        finalMime = "image/png";
        width = result.width;
        height = result.height;
      }
    }

    const rel = path.relative(projectRoot(), finalAbs).split(path.sep).join("/");
    const { getDb } = await import("@/lib/db");
    const db = getDb();
    const res = db
      .prepare(
        "INSERT INTO signatures (name, file_path, signature_role, source_file, mime_type, width, height) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(name, rel, role, "upload", finalMime, width, height);
    const id = Number(res.lastInsertRowid);
    const { audit } = await import("@/lib/db");
    audit(user, "signature.upload", "signature", id, { name, role });
    return Response.json({ id, name, role, file_path: rel }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
