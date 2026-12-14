"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, ImagePlus, Loader2, PenLine, Save, Settings2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Signature = {
  id: number;
  name: string;
  signature_role: string;
  file_path: string;
  active: number;
};

type Slot = {
  id: number;
  template_key: string;
  slot_key: string;
  label: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  required: boolean;
  signature_id: number | null;
  signature_name: string | null;
};

export function SignatureManager({
  signatures,
  slots,
  templates,
}: {
  signatures: Signature[];
  slots: Slot[];
  templates: Array<{ key: string; label: string }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadRole, setUploadRole] = useState("signature");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [boxes, setBoxes] = useState<Record<number, { x: number; y: number; w: number; h: number }>>(
    Object.fromEntries(slots.map((s) => [s.id, { x: s.x, y: s.y, w: s.w, h: s.h }])),
  );

  async function assign(slot: Slot, signatureId: number | null) {
    setBusy(`slot-${slot.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/signature-slots/${slot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature_id: signatureId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setBusy(null);
    }
  }

  async function saveBox(slot: Slot) {
    setBusy(`box-${slot.id}`);
    setError(null);
    try {
      const box = boxes[slot.id];
      const res = await fetch(`/api/signature-slots/${slot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x: box.x, y: box.y, w: box.w, h: box.h }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan posisi");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan posisi");
    } finally {
      setBusy(null);
    }
  }

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile || !uploadName.trim()) {
      setError("Nama dan file gambar wajib diisi");
      return;
    }
    setBusy("upload");
    setError(null);
    try {
      const form = new FormData();
      form.set("name", uploadName.trim());
      form.set("role", uploadRole);
      form.set("file", uploadFile);
      const res = await fetch("/api/signatures", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Gagal mengunggah");
      setUploadName("");
      setUploadFile(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          {templates.map((tpl) => {
            const tplSlots = slots.filter((s) => s.template_key === tpl.key);
            if (tplSlots.length === 0) return null;
            return (
              <Card key={tpl.key}>
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold">{tpl.label}</h2>
                    <p className="text-xs text-neutral-500">{tplSlots.length} area gambar</p>
                  </div>
                </div>
                <CardContent className="space-y-4">
                  {tplSlots.map((slot) => {
                    const sig = signatures.find((s) => s.id === slot.signature_id);
                    const box = boxes[slot.id];
                    return (
                      <div key={slot.id} className="rounded-xl border border-line p-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                          <div className="flex h-20 w-40 shrink-0 items-center justify-center rounded-lg border border-dashed border-line bg-neutral-50">
                            {sig ? (
                              <img
                                src={`/api/signatures/${sig.id}/file`}
                                alt={sig.name}
                                className="max-h-[72px] max-w-[152px] object-contain"
                              />
                            ) : (
                              <span className="text-[11px] text-neutral-400">Belum diatur</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">{slot.label}</span>
                              <Badge tone={slot.required ? "amber" : "neutral"}>
                                {slot.required ? "Wajib" : "Opsional"}
                              </Badge>
                              <Badge tone="neutral">{slot.kind}</Badge>
                            </div>
                            <div className="flex items-center gap-2">
                              <Select
                                value={slot.signature_id ?? ""}
                                onChange={(e) => assign(slot, e.target.value ? Number(e.target.value) : null)}
                                className="h-9 text-xs"
                                disabled={busy !== null}
                              >
                                <option value="">— Tidak ada —</option>
                                {signatures.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name} ({s.signature_role})
                                  </option>
                                ))}
                              </Select>
                              {busy === `slot-${slot.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                            </div>
                          </div>
                        </div>

                        <details className="mt-3">
                          <summary className="flex cursor-pointer items-center gap-1 text-xs text-neutral-500 hover:text-black">
                            <Settings2 className="h-3.5 w-3.5" /> Posisi & ukuran (px)
                          </summary>
                          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                            {(["x", "y", "w", "h"] as const).map((key) => (
                              <label key={key} className="space-y-1 text-[11px] uppercase text-neutral-500">
                                <span>{key}</span>
                                <Input
                                  type="number"
                                  value={box[key]}
                                  onChange={(e) =>
                                    setBoxes((prev) => ({
                                      ...prev,
                                      [slot.id]: { ...prev[slot.id], [key]: Number(e.target.value) },
                                    }))
                                  }
                                  className="h-8 text-xs"
                                />
                              </label>
                            ))}
                            <div className="flex items-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => saveBox(slot)}
                                disabled={busy !== null}
                                className="w-full"
                              >
                                {busy === `box-${slot.id}` ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Save className="h-3.5 w-3.5" />
                                )}
                                Simpan
                              </Button>
                            </div>
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="space-y-6">
          <Card>
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <ImagePlus className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Unggah Gambar Baru</h2>
                <p className="text-xs text-neutral-500">PNG/JPG/WEBP, maksimal 5 MB</p>
              </div>
            </div>
            <CardContent>
              <form onSubmit={upload} className="space-y-3">
                <Field label="Nama" required>
                  <Input value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="contoh: Tanda Tangan FS Baru" />
                </Field>
                <Field label="Jenis" required>
                  <Select value={uploadRole} onChange={(e) => setUploadRole(e.target.value)}>
                    <option value="signature">Tanda Tangan</option>
                    <option value="logo">Logo</option>
                    <option value="letterhead">Letterhead</option>
                  </Select>
                </Field>
                <Field label="File Gambar" required>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="block w-full cursor-pointer rounded-lg border border-line bg-white p-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-black file:px-3 file:py-1.5 file:text-xs file:text-white"
                  />
                </Field>
                <Button type="submit" className="w-full" disabled={busy !== null}>
                  {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  Unggah
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">Daftar Gambar</h2>
              <p className="text-xs text-neutral-500">{signatures.length} gambar tersedia</p>
            </div>
            <CardContent className="max-h-[420px] space-y-2 overflow-auto">
              {signatures.map((s) => (
                <div key={s.id} className="flex items-center gap-3 rounded-lg border border-line p-2">
                  <div className="flex h-10 w-14 items-center justify-center rounded border border-line bg-neutral-50">
                    <img src={`/api/signatures/${s.id}/file`} alt={s.name} className="max-h-9 max-w-12 object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{s.name}</p>
                    <p className="text-[11px] text-neutral-500">{s.signature_role}</p>
                  </div>
                  <Badge tone={s.active ? "green" : "neutral"}>{s.active ? "Aktif" : "Nonaktif"}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
