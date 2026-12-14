"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  Play,
  RefreshCw,
  Upload,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

type Job = {
  id: number;
  filename: string;
  status: string;
  totalRows: number;
  processedRows: number;
  insertedRows: number;
  updatedRows: number;
  errorRows: number;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
};

type Initial = {
  jobs: Job[];
  assets: number;
  workbook: string;
  workbookExists: boolean;
};

export function ImportManager({ initial }: { initial: Initial }) {
  const router = useRouter();
  const [jobs, setJobs] = useState(initial.jobs);
  const [assets, setAssets] = useState(initial.assets);
  const [workbookExists, setWorkbookExists] = useState(initial.workbookExists);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<number | null>(null);
  const [rebuildOutput, setRebuildOutput] = useState<string[] | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  async function refreshList() {
    const res = await fetch("/api/admin/import", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setJobs(data.jobs || []);
    setAssets(data.assets || 0);
    setWorkbookExists(Boolean(data.workbookExists));
  }

  function pollJob(jobId: number) {
    setActiveJob(jobId);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/admin/import/${jobId}`, { cache: "no-store" });
        if (!res.ok) return;
        const job: Job = await res.json();
        setJobs((prev) => {
          const exists = prev.some((j) => j.id === job.id);
          return exists ? prev.map((j) => (j.id === job.id ? job : j)) : [job, ...prev];
        });
        if (job.status === "completed" || job.status === "failed") {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setActiveJob(null);
          await refreshList();
          router.refresh();
        }
      } catch {
        // keep polling
      }
    }, 2000);
  }

  async function startImport() {
    if (!file) {
      setError("Pilih file .xlsx terlebih dahulu");
      return;
    }
    setBusy("upload");
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/admin/import", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal memulai import");
      setNotice(`Import dimulai (job #${data.jobId}). Proses berjalan di latar belakang.`);
      setFile(null);
      pollJob(Number(data.jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memulai import");
    } finally {
      setBusy(null);
    }
  }

  async function startDefaultImport() {
    setBusy("default");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useDefault: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal memulai import");
      setNotice(`Import workbook sumber dimulai (job #${data.jobId}).`);
      pollJob(Number(data.jobId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memulai import");
    } finally {
      setBusy(null);
    }
  }

  async function rebuildTemplates() {
    setBusy("templates");
    setError(null);
    setNotice(null);
    setRebuildOutput(null);
    try {
      const res = await fetch("/api/admin/templates", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal rebuild template");
      setRebuildOutput(data.output || []);
      setNotice("Template berhasil diekstrak ulang dari workbook.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal rebuild template");
    } finally {
      setBusy(null);
    }
  }

  const active = activeJob ? jobs.find((j) => j.id === activeJob) : null;

  return (
    <div className="space-y-6">
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-neutral-50">
              <Database className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs uppercase tracking-wide text-neutral-500">Aset di Database</p>
              <p className="text-2xl font-semibold">{assets.toLocaleString("id-ID")}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-neutral-50">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-neutral-500">Workbook Sumber</p>
              <p className="truncate text-sm font-medium">{initial.workbook}</p>
              <p className="text-[11px] text-neutral-400">{workbookExists ? "Tersedia" : "Tidak ditemukan"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-neutral-50">
              <RefreshCw className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs uppercase tracking-wide text-neutral-500">Job Terakhir</p>
              <p className="text-sm font-medium">{jobs[0] ? `#${jobs[0].id} · ${jobs[0].status}` : "Belum ada"}</p>
              <p className="text-[11px] text-neutral-400">{jobs[0] ? formatDateTime(jobs[0].createdAt) : "-"}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {active ? (
        <Card className="border-black">
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <Loader2 className="h-4 w-4 animate-spin" />
                {active.status === "pending" ? "Menunggu proses..." : "Mengimport data..."}
              </span>
              <span className="text-neutral-500">
                {active.processedRows.toLocaleString("id-ID")} / {active.totalRows.toLocaleString("id-ID")} baris
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full bg-black transition-all"
                style={{
                  width: `${active.totalRows > 0 ? Math.min(100, (active.processedRows / active.totalRows) * 100) : 5}%`,
                }}
              />
            </div>
            <p className="text-xs text-neutral-500">{active.message || "Memproses workbook..."}</p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <Card>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Import Workbook Baru</h2>
            <p className="text-xs text-neutral-500">
              Unggah file .xlsx dengan sheet <code className="font-mono">data</code> dan header yang sama.
            </p>
          </div>
          <CardContent className="space-y-4">
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full cursor-pointer rounded-lg border border-line bg-white p-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-black file:px-3 file:py-1.5 file:text-xs file:text-white"
            />
            {file ? <p className="text-xs text-neutral-500">Dipilih: {file.name} ({Math.round(file.size / 1024)} KB)</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button onClick={startImport} disabled={busy !== null || !file}>
                {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Mulai Import
              </Button>
              <Button variant="outline" onClick={startDefaultImport} disabled={busy !== null || !workbookExists}>
                {busy === "default" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Gunakan Workbook Sumber
              </Button>
            </div>
            <p className="text-xs text-neutral-400">
              Import berjalan di latar belakang. Halaman ini akan memperbarui status secara otomatis.
            </p>
          </CardContent>
        </Card>

        <Card>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Rebuild Template</h2>
            <p className="text-xs text-neutral-500">
              Ekstrak ulang layout template dari workbook sumber (tanpa mengubah database aset).
            </p>
          </div>
          <CardContent className="space-y-3">
            <Button variant="outline" onClick={rebuildTemplates} disabled={busy !== null}>
              {busy === "templates" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}
              Rebuild Template
            </Button>
            {rebuildOutput ? (
              <pre className="max-h-40 overflow-auto rounded-lg border border-line bg-neutral-50 p-3 text-[11px] text-neutral-600">
                {rebuildOutput.join("\n")}
              </pre>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Riwayat Import</h2>
          <p className="text-xs text-neutral-500">15 job terakhir</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-5 py-3 font-medium">Job</th>
                <th className="px-5 py-3 font-medium">File</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Baris</th>
                <th className="px-5 py-3 font-medium">Baru</th>
                <th className="px-5 py-3 font-medium">Update</th>
                <th className="px-5 py-3 font-medium">Error</th>
                <th className="px-5 py-3 font-medium">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-sm text-neutral-500">
                    Belum ada riwayat import.
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-neutral-50">
                    <td className="px-5 py-3 font-mono text-xs">#{job.id}</td>
                    <td className="max-w-[220px] truncate px-5 py-3 text-xs">{job.filename}</td>
                    <td className="px-5 py-3">
                      <Badge
                        tone={
                          job.status === "completed" ? "green" : job.status === "failed" ? "red" : "amber"
                        }
                      >
                        {job.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-xs">{job.processedRows.toLocaleString("id-ID")}</td>
                    <td className="px-5 py-3 text-xs">{job.insertedRows.toLocaleString("id-ID")}</td>
                    <td className="px-5 py-3 text-xs">{job.updatedRows.toLocaleString("id-ID")}</td>
                    <td className="px-5 py-3 text-xs">{job.errorRows}</td>
                    <td className="px-5 py-3 text-xs text-neutral-500">{formatDateTime(job.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
