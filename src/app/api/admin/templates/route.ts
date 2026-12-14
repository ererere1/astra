import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { apiError, requireApiAdmin } from "@/lib/api";
import { audit, projectRoot } from "@/lib/db";
import { clearDescriptorCache } from "@/lib/documents/render";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const user = requireApiAdmin(req);
    const python = path.join(projectRoot(), ".venv", "bin", "python");
    if (!fs.existsSync(python)) return Response.json({ error: "Python venv tidak ditemukan" }, { status: 500 });
    const result = spawnSync(python, [path.join(projectRoot(), "scripts", "extract_templates.py")], {
      cwd: projectRoot(),
      env: process.env,
      encoding: "utf-8",
      timeout: 120000,
    });
    if (result.status !== 0) {
      return Response.json(
        { error: "Ekstraksi template gagal", output: (result.stderr || result.stdout || "").slice(-2000) },
        { status: 500 },
      );
    }
    clearDescriptorCache();
    audit(user, "templates.rebuild", "template", null, {});
    return Response.json({
      ok: true,
      output: (result.stdout || "").trim().split("\n").slice(-8),
    });
  } catch (err) {
    return apiError(err);
  }
}
