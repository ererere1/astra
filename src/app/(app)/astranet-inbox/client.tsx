"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Download, FileText, Inbox, Link2, Loader2, RefreshCw, Search, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";

type Extracted = {
  problem: string | null;
  deviceProblem: string | null;
  tagId: string | null;
  tagCandidates?: string[];
  tagSelectionRequired?: boolean;
  serial: string | null;
  referenceTicket: string | null;
  note: string | null;
  userHint: string | null;
  fsUpdateHint: string | null;
  assetMatchStatus?: string | null;
  extractionStatus?: string | null;
} | null;

type Message = {
  id: number;
  externalMessageId: string | null;
  subject: string | null;
  sender: string | null;
  receivedAt: string | null;
  rawMessage: string;
  ticketNumber: string | null;
  requestType: string | null;
  requester: string | null;
  ticketDate: string | null;
  stepStatus: string | null;
  extractedData: Extracted;
  processingStatus: string;
  errorMessage: string | null;
  createdAt: string;
};

type Ticket = {
  id: number;
  referenceTicket: string;
  tagId: string | null;
  serialNumber: string | null;
  userName: string | null;
  fsUpdate: string | null;
  status: string;
  matchStatus: string | null;
  documentDocxPath: string | null;
  documentPdfPath: string | null;
  createdAt: string;
};

type Draft = {
  messageId?: number | null;
  referenceTicket: string;
  problem: string;
  deviceProblem: string;
  tagId: string;
  serialNumber: string;
  userName: string;
  fsUpdate: string;
  note: string;
};

const emptyDraft: Draft = { referenceTicket: "", problem: "", deviceProblem: "", tagId: "", serialNumber: "", userName: "", fsUpdate: "", note: "" };

function statusTone(status: string): "neutral" | "green" | "amber" | "red" | "black" {
  switch (status) {
    case "generated":
    case "matched":
      return "green";
    case "extracted":
      return "black";
    case "needs_review":
      return "amber";
    case "failed":
      return "red";
    default:
      return "neutral";
  }
}

export function AstranetInboxClient({ role, bridgeKey, initialMessages, initialTickets }: { role: "admin" | "operator"; bridgeKey: string; initialMessages: Message[]; initialTickets: Ticket[] }) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [tickets, setTickets] = useState<Ticket[]>(initialTickets);
  const [selectedId, setSelectedId] = useState<number | null>(initialMessages[0]?.id ?? null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [pasteSubject, setPasteSubject] = useState("");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [matchInfo, setMatchInfo] = useState<{ status: string; asset?: any; normalized?: any } | null>(null);
  const [duplicate, setDuplicate] = useState<{ ticketId: number } | null>(null);
  const [lastGenerated, setLastGenerated] = useState<{ ticketId: number; referenceTicket: string; docxPath?: string | null; pdfPath?: string | null } | null>(null);

  const selected = useMemo(() => messages.find((m) => m.id === selectedId) || null, [messages, selectedId]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return messages;
    return messages.filter((m) => [m.subject, m.sender, m.rawMessage, m.processingStatus, m.ticketNumber, m.requestType, m.requester, m.extractedData?.referenceTicket, m.extractedData?.tagId].filter(Boolean).some((v) => String(v).toLowerCase().includes(s)));
  }, [messages, q]);

  async function api(path: string, init?: RequestInit) {
    const res = await fetch(path, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Permintaan gagal");
    return data;
  }

  async function refresh() {
    setBusy("refresh");
    setError(null);
    try {
      const data = await api("/api/astranet/messages?limit=80");
      setMessages(data.items || []);
      const t = await api("/api/monitoring-tickets?limit=20");
      setTickets(t.items || []);
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function ingestManual() {
    if (!pasteText.trim()) { setError("Isi pesan wajib diisi"); return; }
    setBusy("ingest"); setError(null); setNotice(null);
    try {
      const data = await api("/api/astranet/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autoExtract: true, messages: [{ subject: pasteSubject || "Manual paste", rawMessage: pasteText, source: "manual" }] }) });
      setNotice(`Pesan disimpan. Inserted: ${data.inserted}, duplikat: ${data.duplicates}.`);
      setPasteText(""); setPasteSubject("");
      await refresh();
      if (data.items?.[0]?.id) { setSelectedId(data.items[0].id); await loadDraft(data.items[0].id); }
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function extractMessage(id: number) {
    setBusy(`extract-${id}`); setError(null); setNotice(null);
    try {
      const data = await api(`/api/astranet/messages/${id}/extract`, { method: "POST" });
      setMessages((prev) => prev.map((m) => m.id === id ? data.item : m));
      setNotice("Ekstraksi tiket selesai.");
      await loadDraft(id);
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function loadDraft(messageId: number) {
    setBusy(`draft-${messageId}`); setError(null); setDuplicate(null);
    try {
      const data = await api(`/api/monitoring-tickets/draft?messageId=${messageId}`);
      setDraft({
        messageId,
        referenceTicket: data.draft.referenceTicket || "",
        problem: data.draft.problem || "",
        deviceProblem: data.draft.deviceProblem || "",
        tagId: data.draft.tagId || "",
        serialNumber: data.draft.serialNumber || "",
        userName: data.draft.userName || "",
        fsUpdate: data.draft.fsUpdate || "",
        note: data.draft.note || "",
      });
      setMatchInfo(data.match || null);
      if (data.match?.status === "not_found") setNotice("Tag ID tidak ditemukan di database aset. Isi manual/cek Tag ID.");
      else if (data.match?.status === "duplicate") setNotice("Tag ID memiliki duplikat di database aset. Perlu review.");
      else if (data.match?.status === "exact") setNotice("Aset cocok (exact match). Lengkapi User dan FS Update lalu generate.");
      else setNotice("Data diekstrak. Periksa field yang belum lengkap.");
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function lookupTag() {
    if (!draft.tagId.trim()) return;
    setBusy("lookup"); setError(null);
    try {
      const res = await fetch(`/api/assets/lookup?tag=${encodeURIComponent(draft.tagId.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal lookup aset");
      if (data.asset) {
        setDraft((d) => ({ ...d, serialNumber: d.serialNumber || data.asset.full_serial_number || data.asset.serial_number || "", tagId: data.asset.tag_id || d.tagId }));
        setMatchInfo({ status: "exact", asset: data.asset });
        setNotice("Aset ditemukan. Serial number diisi dari database.");
      } else {
        setMatchInfo({ status: "not_found" });
        setNotice("Tag ID tidak ditemukan di database aset.");
      }
    } catch (e: any) { setError(e.message); } finally { setBusy(null); }
  }

  async function generate(forceNewVersion = false, regenerateId?: number) {
    setBusy("generate"); setError(null); setNotice(null); setDuplicate(null);
    try {
      const data = await api("/api/monitoring-tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, forceNewVersion, regenerateId: regenerateId ?? null }) });
      setLastGenerated(data);
      setNotice(`Dokumen monitoring berhasil dibuat (${data.referenceTicket}).`);
      await refresh();
    } catch (e: any) {
      setError(e.message);
      if (e.message.includes("sudah pernah dibuat")) {
        // try to find existing by ref
        try {
          const t = await api(`/api/monitoring-tickets?q=${encodeURIComponent(draft.referenceTicket)}`);
          const found = (t.items || []).find((x: any) => x.referenceTicket === draft.referenceTicket);
          if (found) setDuplicate({ ticketId: found.id });
        } catch { /* ignore */ }
      }
    } finally { setBusy(null); }
  }

  async function copyBridge() {
    const text = `ASTRANET_BRIDGE_URL=${window.location.origin}\nASTRANET_BRIDGE_KEY=${bridgeKey}`;
    await navigator.clipboard.writeText(text);
    setNotice("Konfigurasi bridge disalin.");
  }

  return (
    <div className="space-y-6">
      {error ? <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div> : null}
      {notice ? <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{notice}</span></div> : null}

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2"><Inbox className="h-4 w-4" /><div><h2 className="text-sm font-semibold">Koneksi Astranet</h2><p className="text-xs text-neutral-500">Baca inbox dari Chrome yang sudah login ke Astranet.</p></div></div>
            <Button variant="outline" size="sm" onClick={refresh} disabled={busy === "refresh"}>{busy === "refresh" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh</Button>
          </div>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg border border-line bg-neutral-50 p-3">
              <p className="font-medium">Cara koneksi (aman, tanpa ambil cookie)</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-neutral-600">
                <li>Buka Astranet di Chrome dan login seperti biasa.</li>
                <li>Install Chrome Extension dari folder <code>extension/</code> (Load unpacked).</li>
                <li>Isi URL aplikasi lokal dan Bridge Key di extension.</li>
                <li>Buka <code>/group/guest/check-inbox</code>, pilih Ticket Number, klik “Buka Detail Tiket”, lalu “Extract Ticket”.</li>
                <li>Klik “Send to Local App”, lalu review/generate dokumen di halaman ini.</li>
              </ol>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-line p-3"><p className="text-xs text-neutral-500">URL Aplikasi Lokal</p><p className="mt-1 break-all font-mono text-xs">{typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}</p></div>
              <div className="rounded-lg border border-line p-3"><p className="text-xs text-neutral-500">Bridge Key {role !== "admin" ? "(admin only)" : ""}</p><p className="mt-1 break-all font-mono text-xs">{bridgeKey || "Minta admin untuk melihat key."}</p></div>
            </div>
            {role === "admin" ? <div className="flex gap-2"><Button variant="outline" size="sm" onClick={copyBridge}><Copy className="h-4 w-4" /> Salin Config</Button><span className="self-center text-xs text-neutral-500">Endpoint: <code>/api/astranet/ingest</code></span></div> : null}
            <p className="text-xs text-neutral-500">Status browser/extension tidak bisa dideteksi otomatis dari web app; gunakan extension untuk mengirim pesan. Fallback: paste isi pesan di bawah.</p>
          </CardContent>
        </Card>

        <Card>
          <div className="border-b border-line px-5 py-4"><h2 className="text-sm font-semibold">Fallback: Paste / Import Pesan</h2><p className="text-xs text-neutral-500">Gunakan jika extension belum bisa membaca inbox Astranet.</p></div>
          <CardContent className="space-y-3">
            <Field label="Subject (opsional)"><Input value={pasteSubject} onChange={(e) => setPasteSubject(e.target.value)} placeholder="Subject / judul pesan" /></Field>
            <Field label="Isi Pesan Astranet" required>
              <Textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={8} placeholder={"Paste isi tiket dari inbox Astranet di sini...\n\nContoh berisi: Problem, Device Problem, Tag ID, Serial, Refer Tiket Problem, Note"} />
            </Field>
            <div className="flex gap-2">
              <Button onClick={ingestManual} disabled={busy === "ingest"}>{busy === "ingest" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Simpan & Ekstrak</Button>
              <Button variant="outline" onClick={() => { setPasteText(""); setPasteSubject(""); }}>Bersihkan</Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div><h2 className="text-sm font-semibold">Inbox / Pesan Masuk</h2><p className="text-xs text-neutral-500">{messages.length} pesan tersimpan. Duplikat otomatis diabaikan.</p></div>
            </div>
            <div className="relative mt-3"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari subject, pengirim, tiket, tag..." className="pl-9" /></div>
          </div>
          <CardContent className="p-0">
            <div className="max-h-[520px] divide-y divide-line overflow-auto">
              {filtered.length === 0 ? <div className="px-5 py-10 text-center text-sm text-neutral-500">Belum ada pesan. Kirim dari extension atau paste manual.</div> : filtered.map((m) => (
                <button key={m.id} type="button" onClick={() => { setSelectedId(m.id); if (m.extractedData) void loadDraft(m.id); }} className={`block w-full px-5 py-3 text-left hover:bg-neutral-50 ${selectedId === m.id ? "bg-neutral-50" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{m.ticketNumber || m.subject || "(Tanpa tiket)"}</p>
                      <p className="truncate text-xs text-neutral-500">{[m.requestType, m.requester || m.sender, m.ticketDate || m.receivedAt].filter(Boolean).join(" · ") || m.createdAt}</p>
                      <p className="mt-1 truncate text-xs text-neutral-400">{[m.stepStatus ? `Status: ${m.stepStatus}` : "", m.extractedData?.tagId ? `Tag: ${m.extractedData.tagId}` : "", m.extractedData?.serial ? `Serial: ${m.extractedData.serial}` : ""].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Badge tone={statusTone(m.processingStatus)}>{m.processingStatus}</Badge>
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Preview & Ekstraksi</h2>
            <p className="text-xs text-neutral-500">Pilih pesan, ekstrak tiket, lalu cocokkan ke database aset.</p>
          </div>
          <CardContent className="space-y-4">
            {!selected ? <p className="text-sm text-neutral-500">Pilih pesan dari daftar.</p> : (
              <>
                <div className="rounded-lg border border-line bg-neutral-50 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-neutral-600">Isi pesan</p>
                    <Button size="sm" variant="outline" onClick={() => extractMessage(selected.id)} disabled={busy === `extract-${selected.id}`}>
                      {busy === `extract-${selected.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Extract Ticket
                    </Button>
                  </div>
                  <pre className="max-h-44 overflow-auto whitespace-pre-wrap text-xs text-neutral-700">{selected.rawMessage}</pre>
                </div>

                {selected.extractedData ? (
                  <div className="rounded-lg border border-line bg-white p-3 text-xs">
                    <p className="mb-2 font-medium text-neutral-800">Ringkasan Ekstraksi</p>
                    <p className="text-neutral-600"><span className="font-medium">Problem Description:</span> <span className="whitespace-pre-wrap">{selected.extractedData.problem || "-"}</span></p>
                    <p className="text-neutral-600"><span className="font-medium">Tag ID:</span> {selected.extractedData.tagId || "-"}</p>
                    <p className="text-neutral-600"><span className="font-medium">Asset Match:</span> {selected.extractedData.assetMatchStatus || "-"}</p>
                    <p className="text-neutral-600"><span className="font-medium">Serial Number:</span> {selected.extractedData.serial || "-"}</p>
                    <p className="text-neutral-600"><span className="font-medium">Refer Tiket Problem:</span> {selected.extractedData.referenceTicket || "-"}</p>
                    {!selected.extractedData.tagId ? (
                      <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-800">
                        {selected.extractedData.tagCandidates && selected.extractedData.tagCandidates.length > 1
                          ? `Beberapa kandidat Tag ID ditemukan: ${selected.extractedData.tagCandidates.join(", ")}. Pilih satu secara manual.`
                          : "Tag ID tidak ditemukan pada Problem Description. Silakan periksa data secara manual."}
                      </p>
                    ) : null}
                    {selected.extractedData.extractionStatus === "needs_review" ? <p className="mt-1 text-amber-700">Status: Needs Review</p> : null}
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Refer Tiket Problem" required><Input value={draft.referenceTicket} onChange={(e) => setDraft({ ...draft, referenceTicket: e.target.value })} placeholder="0107260096996" /></Field>
                  <Field label="Tag ID" required hint={matchInfo?.status ? `Match: ${matchInfo.status}` : "Dipakai untuk lookup aset"}>
                    <div className="flex gap-2"><Input value={draft.tagId} onChange={(e) => setDraft({ ...draft, tagId: e.target.value })} placeholder="#IT000141866" /><Button type="button" variant="outline" onClick={lookupTag} disabled={busy === "lookup"}>{busy === "lookup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}</Button></div>
                  </Field>
                  <Field label="Problem" required className="sm:col-span-2"><Textarea value={draft.problem} onChange={(e) => setDraft({ ...draft, problem: e.target.value })} rows={2} /></Field>
                  <Field label="Device Problem"><Input value={draft.deviceProblem} onChange={(e) => setDraft({ ...draft, deviceProblem: e.target.value })} placeholder="240 G8" /></Field>
                  <Field label="Serial (dari DB / validasi)"><Input value={draft.serialNumber} onChange={(e) => setDraft({ ...draft, serialNumber: e.target.value })} placeholder="Otomatis dari asset" /></Field>
                  <Field label="User (manual)" required><Input value={draft.userName} onChange={(e) => setDraft({ ...draft, userName: e.target.value })} placeholder="hanifa/H352" /></Field>
                  <Field label="FS Update (manual)" required><Input value={draft.fsUpdate} onChange={(e) => setDraft({ ...draft, fsUpdate: e.target.value })} placeholder="lcd dead pixel" /></Field>
                  <Field label="Note" className="sm:col-span-2"><Textarea value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} rows={3} /></Field>
                </div>

                {matchInfo?.asset ? (
                  <div className="rounded-lg border border-line bg-neutral-50 p-3 text-xs text-neutral-600">
                    <p className="font-medium text-neutral-800">Asset Match (Exact)</p>
                    <p className="mt-1">Asset: {matchInfo.asset.asset_number || "-"} · Tag: {matchInfo.asset.tag_id || "-"} · Serial: {matchInfo.asset.full_serial_number || matchInfo.asset.serial_number || "-"}</p>
                    <p>Deskripsi: {matchInfo.asset.asset_description || "-"}</p>
                    <p>Hostname: {matchInfo.asset.hostname || "-"} · Email: {matchInfo.asset.email || "-"}</p>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => generate(false)} disabled={busy === "generate"}>{busy === "generate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Generate Dokumen</Button>
                  {duplicate ? (
                    <>
                      <Button variant="outline" onClick={() => window.open(`/api/monitoring-tickets/${duplicate.ticketId}/pdf`, "_blank")}>Open Existing</Button>
                      <Button variant="outline" onClick={() => generate(false, duplicate.ticketId)}>Regenerate</Button>
                      <Button variant="outline" onClick={() => generate(true)}>Create New Version</Button>
                    </>
                  ) : null}
                </div>

                {lastGenerated ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                    <p className="font-medium text-emerald-800">Dokumen siap: {lastGenerated.referenceTicket}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {lastGenerated.docxPath ? <a className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs" href={`/api/monitoring-tickets/${lastGenerated.ticketId}/docx`}><Download className="h-3.5 w-3.5" />Download DOCX</a> : null}
                      {lastGenerated.pdfPath ? <a className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs" href={`/api/monitoring-tickets/${lastGenerated.ticketId}/pdf`} target="_blank"><FileText className="h-3.5 w-3.5" />Preview PDF</a> : null}
                      {lastGenerated.pdfPath ? <a className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs" href={`/api/monitoring-tickets/${lastGenerated.ticketId}/pdf?download=1`}><Download className="h-3.5 w-3.5" />Download PDF</a> : null}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <div className="border-b border-line px-5 py-4"><h2 className="text-sm font-semibold">Riwayat Dokumen Monitoring</h2><p className="text-xs text-neutral-500">Dokumen yang dihasilkan dari tiket Astranet.</p></div>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500"><tr><th className="px-4 py-3">Ref Tiket</th><th className="px-4 py-3">Tag / Asset</th><th className="px-4 py-3">User</th><th className="px-4 py-3">FS Update</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Dibuat</th><th className="px-4 py-3">Aksi</th></tr></thead>
              <tbody className="divide-y divide-line">
                {tickets.length === 0 ? <tr><td className="px-4 py-8 text-center text-neutral-500" colSpan={7}>Belum ada dokumen monitoring.</td></tr> : tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3 font-medium">{t.referenceTicket}</td>
                    <td className="px-4 py-3 text-xs text-neutral-600"><div className="font-mono">{t.tagId || "-"}</div><div>{t.serialNumber || "-"}</div></td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{t.userName || "-"}</td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{t.fsUpdate || "-"}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(t.status)}>{t.status}</Badge></td>
                    <td className="px-4 py-3 text-xs text-neutral-500">{t.createdAt}</td>
                    <td className="px-4 py-3"><div className="flex gap-2 text-xs">
                      {t.documentDocxPath ? <a className="underline" href={`/api/monitoring-tickets/${t.id}/docx`}>DOCX</a> : null}
                      {t.documentPdfPath ? <a className="underline" href={`/api/monitoring-tickets/${t.id}/pdf`} target="_blank">PDF</a> : null}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
