import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dbPath, projectRoot } from "../src/lib/db";

function loadEnv() {
  const envPath = path.join(projectRoot(), ".env");
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore
    }
  }
}

loadEnv();
const args = process.argv.slice(2);
const workbookArg = args[0] || process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
const workbook = path.isAbsolute(workbookArg) ? workbookArg : path.join(projectRoot(), workbookArg);
if (!fs.existsSync(workbook)) {
  console.error("Workbook not found:", workbook);
  process.exit(1);
}
const python = path.join(projectRoot(), ".venv", "bin", "python");
if (!fs.existsSync(python)) {
  console.error("Python venv not found. Run setup first.");
  process.exit(1);
}
const result = spawnSync(
  python,
  [path.join(projectRoot(), "scripts", "import_assets.py"), "--workbook", workbook, "--db", dbPath()],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
