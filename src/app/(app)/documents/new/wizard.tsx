"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
  AlertCircle,
  ListPlus,
  UserRound,
  CalendarDays,
  Building2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate, generateTicketNumber, todayInputValue } from "@/lib/utils";
import {
  DEVICE_CATEGORIES,
  DOCUMENT_TYPES,
  TEMPLATES,
  completenessFor,
  type DocumentTypeKey,
} from "@/lib/documents/templates";

type AssetRow = {
  tag_id: string;
  asset_number: string | null;
  serial_number: string | null;
  full_serial_number: string | null;
  asset_description: string | null;
  email: string | null;
  user_name: string;
  category_device: string;
  completeness: string;
};

type LookupResponse = {
  asset: {
    tag_id: string | null;
    asset_number: string | null;
    serial_number: string | null;
    full_serial_number: string | null;
    asset_description: string | null;
    email: string | null;
  } | null;
  suggestedCategory: string | null;
  error?: string;
};

const STEPS = ["Jenis Dokumen", "Detail Tiket", "Daftar Aset", "Ringkasan"];

export function NewDocumentWizard({ defaultRequester }: { defaultRequester: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [templateKey, setTemplateKey] = useState<DocumentTypeKey>("user_to_cist");
  const template = TEMPLATES[templateKey];
  const [ticketNumber, setTicketNumber] = useState("");
  const [documentDate, setDocumentDate] = useState(todayInputValue());
  const [requester, setRequester] = useState(defaultRequester);
  const [fromCode, setFromCode] = useState("");
  const [fromName, setFromName] = useState("");
  const [toCode, setToCode] = useState("");
  const [toName, setToName] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");

  const [tagInput, setTagInput] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ ticketId: number; documentId: number | null } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTicketNumber(generateTicketNumber());
  }, []);

  useEffect(() => {
    setAssets((prev) =>
      prev.map((a) => ({
        ...a,
        completeness: TEMPLATES[templateKey].columns.completeness
          ? completenessFor(templateKey, a.category_device)
          : "",
      })),
    );
  }, [templateKey]);

  const hasCompleteness = Boolean(template.columns.completeness);
  const hasCategory = Boolean(template.columns.category);
  const totalSteps = STEPS.length;

  const addAssetFromApi = (
    asset: NonNullable<LookupResponse["asset"]>,
    category: string | null,
  ): AssetRow => {
    const cat = category || "";
    return {
      tag_id: asset.tag_id || "",
      asset_number: asset.asset_number,
      serial_number: asset.serial_number,
      full_serial_number: asset.full_serial_number,
      asset_description: asset.asset_description,
      email: asset.email,
      user_name: asset.email || "",
      category_device: cat,
      completeness: hasCompleteness ? completenessFor(templateKey, cat) : "",
    };
  };

  async function lookupTag(tag: string, silent = false) {
    const value = tag.trim();
    if (!value) return;
    setLookupError(null);
    setLookupBusy(true);
    try {
      const res = await fetch(`/api/assets/lookup?tag=${encodeURIComponent(value)}`);
      const data = (await res.json()) as LookupResponse;
      if (!res.ok) {
        if (!silent) setLookupError(data.error || "Gagal mencari aset");
        return;
      }
      if (!data.asset) {
        if (!silent) setLookupError(`Tag ID ${value} tidak ditemukan`);
        return;
      }
      setAssets((prev) => {
        if (prev.some((a) => a.tag_id.toUpperCase() === (data.asset?.tag_id || "").toUpperCase())) {
          if (!silent) setLookupError(`Tag ID ${value} sudah ada dalam daftar`);
          return prev;
        }
        return [...prev, addAssetFromApi(data.asset!, data.suggestedCategory)];
      });
      if (!silent) setTagInput("");
    } catch {
      if (!silent) setLookupError("Tidak dapat menghubungi server");
    } finally {
      setLookupBusy(false);
    }
  }

  async function bulkAdd() {
    const tags = bulkText
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tags.length === 0) return;
    setLookupBusy(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/assets/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags }),
      });
      const data = (await res.json()) as {
        found?: Array<{ tag: string; asset: NonNullable<LookupResponse["asset"]>; suggestedCategory: string | null }>;
        missing?: string[];
        error?: string;
      };
      if (!res.ok) {
        setLookupError(data.error || "Gagal mencari aset");
        return;
      }
      const found = data.found || [];
      setAssets((prev) => {
        const existing = new Set(prev.map((a) => a.tag_id.toUpperCase()));
        const next = [...prev];
        for (const item of found) {
          const tag = (item.asset.tag_id || "").toUpperCase();
          if (existing.has(tag)) continue;
          existing.add(tag);
          next.push(addAssetFromApi(item.asset, item.suggestedCategory));
        }
        return next;
      });
      const missing = data.missing || [];
      if (missing.length) setLookupError(`Tidak ditemukan: ${missing.join(", ")}`);
      else {
        setBulkText("");
        setBulkOpen(false);
      }
    } catch {
      setLookupError("Tidak dapat menghubungi server");
    } finally {
      setLookupBusy(false);
    }
  }

  function updateAsset(tag: string, patch: Partial<AssetRow>) {
    setAssets((prev) =>
      prev.map((a) => {
        if (a.tag_id !== tag) return a;
        const next = { ...a, ...patch };
        if (patch.category_device !== undefined && hasCompleteness) {
          next.completeness = completenessFor(templateKey, patch.category_device);
        }
        return next;
      }),
    );
  }

  function removeAsset(tag: string) {
    setAssets((prev) => prev.filter((a) => a.tag_id !== tag));
  }

  const canNext = useMemo(() => {
    if (step === 1) {
      return Boolean(ticketNumber.trim() && documentDate && requester.trim());
    }
    if (step === 2) return assets.length > 0;
    return true;
  }, [step, ticketNumber, documentDate, requester, assets.length]);

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    setDuplicate(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticket_number: ticketNumber.trim(),
          document_type: templateKey,
          document_date: documentDate,
          requester: requester.trim(),
          from_code: fromCode.trim() || null,
          from_name: fromName.trim() || null,
          to_code: toCode.trim() || null,
          to_name: toName.trim() || null,
          location: location.trim() || null,
          notes: notes.trim() || null,
          assets: assets.map((a) => ({
            tag_id: a.tag_id,
            category_device: a.category_device || null,
            completeness: a.completeness || null,
            user_name: a.user_name || null,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || "Gagal membuat dokumen");
        if (data.code === "duplicate_ticket" && data.details) {
          setDuplicate({
            ticketId: Number(data.details.ticketId || 0),
            documentId: data.details.documentId ? Number(data.details.documentId) : null,
          });
        }
        return;
      }
      router.push(`/documents/${data.documentId}`);
      router.refresh();
    } catch {
      setSubmitError("Tidak dapat menghubungi server");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Stepper step={step} />

      {step === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {DOCUMENT_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTemplateKey(t.key)}
              className={cn(
                "rounded-xl border bg-white p-5 text-left transition-all",
                templateKey === t.key
                  ? "border-black ring-1 ring-black"
                  : "border-line hover:border-neutral-400",
              )}
            >
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-neutral-50">
                  <FileText className="h-5 w-5" />
                </span>
                {templateKey === t.key ? <Badge tone="black">Dipilih</Badge> : null}
              </div>
              <p className="mt-4 text-base font-semibold">{t.label}</p>
              <p className="mt-1 text-sm text-neutral-500">{t.description}</p>
            </button>
          ))}
        </div>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field label="Jenis Dokumen">
              <div className="flex h-10 items-center gap-2 rounded-lg border border-line bg-neutral-50 px-3 text-sm">
                <FileText className="h-4 w-4 text-neutral-500" />
                {template.label}
              </div>
            </Field>
            <Field label="Tanggal Dokumen" required>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <Input type="date" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} className="pl-9" />
              </div>
            </Field>
            <Field label="Tiket Number" required hint="Nomor tiket harus unik">
              <div className="flex gap-2">
                <Input value={ticketNumber} onChange={(e) => setTicketNumber(e.target.value)} placeholder="20260101-120000" />
                <Button type="button" variant="outline" size="icon" title="Generate ulang" onClick={() => setTicketNumber(generateTicketNumber())}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </Field>
            <Field label="Requester" required>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <Input value={requester} onChange={(e) => setRequester(e.target.value)} className="pl-9" placeholder="Nama requester" />
              </div>
            </Field>

            {template.fields.some((f) => f.key === "from_code") ? (
              <Field label="From Code">
                <Input value={fromCode} onChange={(e) => setFromCode(e.target.value)} placeholder="contoh: I350" />
              </Field>
            ) : null}
            {template.fields.some((f) => f.key === "from_name") ? (
              <Field label={templateKey === "movement_to_cist" ? "From" : "From Location"}>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input value={fromName} onChange={(e) => setFromName(e.target.value)} className="pl-9" placeholder="contoh: ISO - Majapahit" />
                </div>
              </Field>
            ) : null}
            {template.fields.some((f) => f.key === "to_code") ? (
              <Field label="To Code">
                <Input value={toCode} onChange={(e) => setToCode(e.target.value)} placeholder="contoh: A000" />
              </Field>
            ) : null}
            {template.fields.some((f) => f.key === "to_name") ? (
              <Field label="To Location">
                <Input value={toName} onChange={(e) => setToName(e.target.value)} placeholder="contoh: AIHO - Menara Astra" />
              </Field>
            ) : null}
            <Field label="Location">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Lokasi (opsional)" />
            </Field>

            <Field label="Catatan" className="sm:col-span-2">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan tambahan (opsional)" rows={3} />
            </Field>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        lookupTag(tagInput);
                      }
                    }}
                    placeholder="Masukkan Tag ID lalu tekan Enter (contoh: IT000079858)"
                    className="pl-9"
                  />
                </div>
                <Button type="button" onClick={() => lookupTag(tagInput)} disabled={lookupBusy || !tagInput.trim()}>
                  {lookupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Tambah
                </Button>
                <Button type="button" variant="outline" onClick={() => setBulkOpen((v) => !v)}>
                  <ListPlus className="h-4 w-4" /> Massal
                </Button>
              </div>

              {bulkOpen ? (
                <div className="rounded-lg border border-line bg-neutral-50 p-3">
                  <p className="mb-2 text-xs text-neutral-500">
                    Tempel beberapa Tag ID (pisahkan dengan spasi, koma, atau baris baru).
                  </p>
                  <Textarea value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={4} placeholder={"IT000079858\nIT000079859"} />
                  <div className="mt-2 flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setBulkOpen(false)}>
                      Batal
                    </Button>
                    <Button type="button" size="sm" onClick={bulkAdd} disabled={lookupBusy || !bulkText.trim()}>
                      {lookupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Tambah semua
                    </Button>
                  </div>
                </div>
              ) : null}

              {lookupError ? (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{lookupError}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <h2 className="text-sm font-semibold">Aset dalam dokumen</h2>
                <p className="text-xs text-neutral-500">{assets.length} aset ditambahkan</p>
              </div>
              <Badge tone="neutral">Kapasitas {template.dataEndRow - template.dataStartRow + 1}/halaman</Badge>
            </div>
            <CardContent className="p-0">
              {assets.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-neutral-500">
                  Belum ada aset. Cari Tag ID di atas untuk menambahkan.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {assets.map((a, index) => (
                    <div key={a.tag_id} className="space-y-2 px-5 py-3">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-xs font-medium">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-medium">{a.tag_id}</span>
                            {a.asset_number ? <span className="text-xs text-neutral-500">Asset {a.asset_number}</span> : null}
                          </div>
                          <p className="truncate text-xs text-neutral-500">{a.asset_description || "-"}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAsset(a.tag_id)}
                          className="rounded-md p-1.5 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid gap-2 pl-9 sm:grid-cols-3">
                        <label className="space-y-1 text-xs">
                          <span className="text-neutral-500">User</span>
                          <Input
                            value={a.user_name}
                            onChange={(e) => updateAsset(a.tag_id, { user_name: e.target.value })}
                            className="h-8 text-xs"
                            placeholder="Email / nama user"
                          />
                        </label>
                        {hasCategory ? (
                          <label className="space-y-1 text-xs">
                            <span className="text-neutral-500">Kategori Device</span>
                            <Select
                              value={a.category_device}
                              onChange={(e) => updateAsset(a.tag_id, { category_device: e.target.value })}
                              className="h-8 text-xs"
                            >
                              <option value="">Pilih kategori</option>
                              {DEVICE_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </Select>
                          </label>
                        ) : null}
                        {hasCompleteness ? (
                          <label className="space-y-1 text-xs">
                            <span className="text-neutral-500">Kelengkapan</span>
                            <Input
                              value={a.completeness}
                              onChange={(e) => updateAsset(a.tag_id, { completeness: e.target.value })}
                              className="h-8 text-xs"
                              placeholder="Kelengkapan"
                            />
                          </label>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Card>
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">Ringkasan Dokumen</h2>
              <p className="text-xs text-neutral-500">Periksa kembali sebelum dokumen dibuat.</p>
            </div>
            <CardContent className="space-y-4">
              <SummaryRow label="Jenis" value={template.label} />
              <SummaryRow label="Tiket" value={ticketNumber} />
              <SummaryRow label="Tanggal" value={formatDate(documentDate)} />
              <SummaryRow label="Requester" value={requester} />
              {fromCode || fromName ? <SummaryRow label="From" value={[fromCode, fromName].filter(Boolean).join(" - ")} /> : null}
              {toCode || toName ? <SummaryRow label="To" value={[toCode, toName].filter(Boolean).join(" - ")} /> : null}
              {location ? <SummaryRow label="Location" value={location} /> : null}
              {notes ? <SummaryRow label="Catatan" value={notes} /> : null}
              <SummaryRow label="Jumlah Aset" value={`${assets.length} aset`} />
            </CardContent>
          </Card>

          <Card>
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">Daftar Aset</h2>
            </div>
            <CardContent className="max-h-80 space-y-2 overflow-auto">
              {assets.map((a, i) => (
                <div key={a.tag_id} className="rounded-lg border border-line px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium">{a.tag_id}</span>
                    <span className="text-neutral-400">#{i + 1}</span>
                  </div>
                  <p className="mt-0.5 truncate text-neutral-500">{a.asset_description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {submitError ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{submitError}</p>
            {duplicate?.documentId ? (
              <a className="mt-1 inline-block font-medium underline" href={`/documents/${duplicate.documentId}`}>
                Buka dokumen yang sudah ada
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0 || submitting}
        >
          <ArrowLeft className="h-4 w-4" /> Kembali
        </Button>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-400">
            Langkah {step + 1} dari {totalSteps}
          </span>
          {step < totalSteps - 1 ? (
            <Button type="button" onClick={() => setStep((s) => Math.min(totalSteps - 1, s + 1))} disabled={!canNext}>
              Lanjut <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" onClick={submit} disabled={submitting || assets.length === 0}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {submitting ? "Membuat PDF..." : "Buat & Simpan Dokumen"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEPS.map((label, index) => {
        const active = index === step;
        const done = index < step;
        return (
          <li
            key={label}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
              active
                ? "border-black bg-black text-white"
                : done
                  ? "border-line bg-white text-black"
                  : "border-line bg-white text-neutral-400",
            )}
          >
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px]",
                active ? "bg-white text-black" : done ? "bg-black text-white" : "bg-neutral-100 text-neutral-500",
              )}
            >
              {done ? <Check className="h-3 w-3" /> : index + 1}
            </span>
            <span className="truncate">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-dashed border-line pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-xs uppercase tracking-wide text-neutral-500">{label}</span>
      <span className="text-sm font-medium">{value || "-"}</span>
    </div>
  );
}
