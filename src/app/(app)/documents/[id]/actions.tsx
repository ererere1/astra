"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DocumentActions({
  id,
  ticketNumber,
  role,
}: {
  id: number;
  ticketNumber: string;
  role: "admin" | "operator";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"regen" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function regenerate() {
    setBusy("regen");
    setError(null);
    try {
      const res = await fetch(`/api/documents/${id}/regenerate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal regenerasi dokumen");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal regenerasi dokumen");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm(`Hapus dokumen ${ticketNumber}? Tindakan ini tidak dapat dibatalkan.`)) return;
    setBusy("delete");
    setError(null);
    try {
      const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menghapus dokumen");
      router.push("/documents");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus dokumen");
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={regenerate} disabled={busy !== null}>
          {busy === "regen" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Regenerate
        </Button>
        {role === "admin" ? (
          <Button variant="danger" onClick={remove} disabled={busy !== null}>
            {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Hapus
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
