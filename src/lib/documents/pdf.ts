import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "../db";

export type PdfResult = {
  pdfPath: string;
  htmlPath: string;
  fileSize: number;
};

function chromeBinary(): string {
  return process.env.CHROME_PATH || "google-chrome-stable";
}

export function documentsDir(): string {
  const dir = path.join(projectRoot(), "storage", "documents");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export async function generatePdfFromHtml(html: string, baseName: string): Promise<PdfResult> {
  const dir = documentsDir();
  const safe = baseName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const stamp = Date.now();
  const htmlPath = path.join(dir, `${safe}-${stamp}.html`);
  const pdfPath = path.join(dir, `${safe}-${stamp}.pdf`);
  fs.writeFileSync(htmlPath, html, "utf-8");

  await new Promise<void>((resolve, reject) => {
    const args = [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--no-pdf-header-footer",
      "--run-all-compositor-stages-before-draw",
      "--virtual-time-budget=4000",
      `--print-to-pdf=${pdfPath}`,
      `file://${htmlPath}`,
    ];
    const child = spawn(chromeBinary(), args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("PDF rendering timed out"));
    }, 60000);
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Chrome exited with code ${code}: ${stderr.slice(-500)}`));
        return;
      }
      resolve();
    });
  });

  if (!fs.existsSync(pdfPath) || fs.statSync(pdfPath).size === 0) {
    throw new Error("PDF file was not produced by Chrome");
  }
  return { pdfPath, htmlPath, fileSize: fs.statSync(pdfPath).size };
}

export function safeUnlink(filePath: string | null | undefined) {
  if (!filePath) return;
  try {
    const abs = path.isAbsolute(filePath) ? filePath : path.join(projectRoot(), filePath);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    // best effort
  }
}

export function relativeToRoot(p: string): string {
  return path.relative(projectRoot(), p).split(path.sep).join("/");
}
