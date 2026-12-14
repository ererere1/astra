import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { getDb, projectRoot, dbPath } from "../src/lib/db";
import { ensureSeed } from "../src/lib/seed";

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

async function main() {
  loadEnv();
  const db = getDb();
  const seed = ensureSeed();
  console.log("Database:", dbPath());
  console.log("Seed:", seed);

  const python = path.join(projectRoot(), ".venv", "bin", "python");
  if (seed.seededSignatures && fs.existsSync(python)) {
    console.log("Removing signature image backgrounds...");
    spawnSync(
      python,
      [path.join(projectRoot(), "scripts", "remove_signature_bg.py"), "--db", dbPath()],
      { stdio: "inherit" },
    );
  }

  const assetCount = Number(db.prepare("SELECT COUNT(*) AS n FROM assets").get()?.n ?? 0);
  console.log("Assets in database:", assetCount);
  if (assetCount === 0) {
    const workbook = process.env.SOURCE_WORKBOOK || "vlookupamb - Copy.xlsx";
    const wbPath = path.isAbsolute(workbook) ? workbook : path.join(projectRoot(), workbook);
    if (!fs.existsSync(wbPath)) {
      console.error("Source workbook not found:", wbPath);
      process.exitCode = 1;
      return;
    }
    if (!fs.existsSync(python)) {
      console.error("Python venv not found. Run: python3 -m venv .venv && .venv/bin/pip install openpyxl pillow");
      process.exitCode = 1;
      return;
    }
    console.log("Importing workbook (this may take a minute)...");
    const result = spawnSync(
      python,
      [path.join(projectRoot(), "scripts", "import_assets.py"), "--workbook", wbPath, "--db", dbPath()],
      { stdio: "inherit" },
    );
    if (result.status !== 0) process.exitCode = result.status ?? 1;
  }

  const templatesDir = path.join(projectRoot(), "storage", "templates");
  const required = ["user_to_cist", "user_to_user", "movement_to_cist", "bast_pengiriman"];
  const missing = required.filter((k) => !fs.existsSync(path.join(templatesDir, `${k}.json`)));
  if (missing.length) {
    console.log("Extracting templates...");
    spawnSync(python, [path.join(projectRoot(), "scripts", "extract_templates.py")], { stdio: "inherit" });
  }

  console.log("Bootstrap complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
