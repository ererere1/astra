import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "../src/lib/db";

if (typeof process.loadEnvFile === "function") {
  const envPath = path.join(projectRoot(), ".env");
  if (fs.existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore
    }
  }
}
const python = path.join(projectRoot(), ".venv", "bin", "python");
if (!fs.existsSync(python)) {
  console.error("Python venv not found.");
  process.exit(1);
}
const result = spawnSync(python, [path.join(projectRoot(), "scripts", "extract_templates.py")], { stdio: "inherit" });
process.exit(result.status ?? 1);
