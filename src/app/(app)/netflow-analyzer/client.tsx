"use client";

import { useMemo, useState } from "react";
import { AlertCircle, Copy, ExternalLink, Globe, Loader2, Network, RefreshCw, Search, Wifi, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import type { NetflowIpGroup, NetflowResolveIpRow, NetflowStatus } from "@/lib/types/netflow-analyzer";

type Props = { initialStatus: NetflowStatus; role: "admin" | "operator"; bridgeKey: string };

const TABS = ["Overview", "Traffic", "Application", "Source", "Destination", "QoS", "Conversation", "NBAR"] as const;
const SOURCE_VIEWS = ["IP Address", "Network", "Resolve IP", "Geolocation"] as const;

function statusTone(status: NetflowStatus["status"]): "green" | "amber" | "red" | "neutral" {
  if (status === "connected") return "green";
  if (status === "login_required" || status === "checking") return "amber";
  if (status === "disconnected" || status === "error") return "red";
  return "neutral";
}

function statusLabel(status: NetflowStatus["status"]) {
  if (status === "connected") return "Terhubung";
  if (status === "login_required") return "Perlu Login";
  if (status === "checking") return "Memeriksa";
  if (status === "disconnected") return "Terputus";
  return "Error";
}

function fmtTime(iso?: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID");
}

export function NetflowAnalyzerClient({ initialStatus, role, bridgeKey }: Props) {
  const [status, setStatus] = useState<NetflowStatus>(initialStatus);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [query, setQuery] = useState("W350");
  const [searching, setSearching] = useState(false);
  const [groups, setGroups] = useState<NetflowIpGroup[]>([]);
  const [groupsFetchedAt, setGroupsFetchedAt] = useState<string | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<NetflowIpGroup | null>(null);
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>("Source");
  const [activeView, setActiveView] = useState<(typeof SOURCE_VIEWS)[number]>("Resolve IP");
  const [rows, setRows] = useState<NetflowResolveIpRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [rowsFetchedAt, setRowsFetchedAt] = useState<string | null>(null);
  const [rowQuery, setRowQuery] = useState("");
  const [sortKey, setSortKey] = useState<"name" | "traffic" | "trafficPercent">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const connected = status.status === "connected";

  async function refreshStatus() {
    setChecking(true);
    try {
      const res = await fetch("/api/netflow-analyzer/status", { cache: "no-store" });
      const data = (await res.json()) as NetflowStatus;
      setStatus(res.ok ? data : { ...initialStatus, status: "error", ok: false, message: (data as any)?.error || "Gagal memeriksa koneksi." });
    } catch {
      setStatus((s) => ({ ...s, ok: false, status: "disconnected", reachable: false, message: "Status Wi-Fi CropAi belum terkonfirmasi. Klik 'Saya terhubung Wi-Fi CropAi' atau kirim status dari extension.", checkedAt: new Date().toISOString() }));
    } finally {
      setChecking(false);
    }
  }

  async function confirmCropAi() {
    setConfirming(true);
    try {
      const res = await fetch("/api/netflow-analyzer/status/confirm", { method: "POST", cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal mengonfirmasi Wi-Fi CropAi.");
      await refreshStatus();
    } catch (err) {
      setStatus((s) => ({
        ...s,
        ok: false,
        status: "error",
        reachable: false,
        message: err instanceof Error ? err.message : "Gagal mengonfirmasi Wi-Fi CropAi.",
        checkedAt: new Date().toISOString(),
      }));
    } finally {
      setConfirming(false);
    }
  }

  async function searchGroups() {
    const q = query.trim();
    setGroupsError(null);
    setSearching(true);
    setSelected(null);
    setRows([]);
    setRowsFetchedAt(null);
    try {
      const res = await fetch(`/api/netflow-analyzer/groups?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Gagal mencari IP Groups");
      setStatus(data.status || status);
      setGroups(Array.isArray(data.items) ? data.items : []);
      setGroupsFetchedAt(data.fetchedAt || new Date().toISOString());
      if ((data.items || []).length === 0 && data.status?.status === "connected") {
        setGroupsError(q ? `Tidak ditemukan IP Groups yang sesuai dengan kata pencarian "${q}" pada data terakhir dari endpoint.` : "Belum ada data IP Groups dari extension. Buka NetFlow Analyzer di Chrome, lalu Baca/Kirim IP Groups.");
      }
      if (data.status?.status !== "connected" && data.status?.message) {
        setGroupsError(data.status.message);
      }
    } catch (err) {
      setGroups([]);
      setGroupsError(err instanceof Error ? err.message : "Gagal mencari IP Groups");
    } finally {
      setSearching(false);
    }
  }

  async function loadResolveIp(group: NetflowIpGroup) {
    setRowsLoading(true);
    setRowsError(null);
    setRows([]);
    setRowsFetchedAt(null);
    setPage(1);
    try {
      const res = await fetch(`/api/netflow-analyzer/groups/${encodeURIComponent(group.id)}/resolve-ip?name=${encodeURIComponent(group.name)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Gagal mengambil data Resolve IP");
      setStatus(data.status || status);
      const result = data.result;
      const items = Array.isArray(result?.items) ? (result.items as NetflowResolveIpRow[]) : [];
      setRows(items);
      setRowsFetchedAt(result?.fetchedAt || new Date().toISOString());
      if (data.status?.status !== "connected") {
        setRowsError(data.status?.message || "Koneksi NetFlow Analyzer tidak tersedia.");
      } else if (items.length === 0) {
        setRowsError("Belum ada data Resolve IP untuk grup ini. Isi DeviceID di popup extension, lalu Baca/Kirim Resolve IP.");
      }
    } catch (err) {
      setRowsError(err instanceof Error ? err.message : "Gagal mengambil data Resolve IP. Silakan periksa koneksi dan coba kembali.");
    } finally {
      setRowsLoading(false);
    }
  }

  const filteredRows = useMemo(() => {
    const q = rowQuery.trim().toLowerCase();
    let list = rows;
    if (q) list = list.filter((r) => `${r.name} ${r.traffic ?? ""} ${r.trafficPercent ?? ""}`.toLowerCase().includes(q));
    const dir = sortDir === "asc" ? 1 : -1;
    const toNum = (v?: string | null) => {
      if (!v) return Number.NEGATIVE_INFINITY;
      const n = parseFloat(String(v).replace(/[^0-9.,-]/g, "").replace(",", "."));
      return Number.isFinite(n) ? n : Number.NEGATIVE_INFINITY;
    };
    return [...list].sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name) * dir;
      if (sortKey === "traffic") return (toNum(a.traffic) - toNum(b.traffic)) * dir;
      return (toNum(a.trafficPercent) - toNum(b.trafficPercent)) * dir;
    });
  }, [rows, rowQuery, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "name" ? "asc" : "desc"); }
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Koneksi NetFlow Analyzer</h2>
                <p className="text-xs text-neutral-500">Konfirmasi Wi-Fi CropAi sebelum mengambil data NetFlow Analyzer.</p>
              </div>
            </div>
            <Badge tone={statusTone(status.status)}>{statusLabel(status.status)}</Badge>
          </div>
          <CardContent className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-neutral-50 p-3">
                <p className="text-xs text-neutral-500">Status</p>
                <p className="mt-1 flex items-center gap-2 font-medium">
                  {status.status === "connected" ? <Wifi className="h-4 w-4 text-emerald-600" /> : <WifiOff className="h-4 w-4 text-amber-600" />}
                  {status.message}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-neutral-50 p-3">
                <p className="text-xs text-neutral-500">Alamat NetFlow</p>
                <p className="mt-1 break-all font-mono text-xs">{status.baseUrl}</p>
                <p className="mt-1 text-xs text-neutral-500">Dicek: {fmtTime(status.checkedAt)}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={refreshStatus} disabled={checking}>
                {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh Koneksi
              </Button>
              <a href={status.baseUrl} target="_blank" rel="noreferrer" className="inline-flex">
                <Button variant="outline" size="sm" type="button"><ExternalLink className="h-4 w-4" /> Buka NetFlow Analyzer</Button>
              </a>
            </div>
            {status.status === "login_required" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Sesi NetFlow Analyzer belum tersedia. Klik “Buka NetFlow Analyzer”, login dengan akun Astra Anda, lalu kembali ke halaman ini dan klik Refresh Koneksi.
              </div>
            ) : null}
            {status.status === "disconnected" || status.status === "error" ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                Browser tidak dapat membaca nama Wi-Fi (SSID) secara otomatis. Jika perangkat sudah terhubung ke <strong>Wi-Fi CropAi</strong>, konfirmasi di sini. Status berlaku 15 menit.
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={confirmCropAi} disabled={confirming}>
                    {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />} Saya terhubung Wi-Fi CropAi
                  </Button>
                </div>
              </div>
            ) : null}
            <p className="text-xs text-neutral-500">Catatan: aplikasi hanya membaca data NetFlow Analyzer (read-only). Login dilakukan langsung di website NetFlow Analyzer; aplikasi ini tidak menyimpan password NetFlow.</p>
          </CardContent>
        </Card>

        <Card>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold">Pencarian IP Groups</h2>
            <p className="text-xs text-neutral-500">Cari grup berdasarkan nama (contoh: W350), lalu pilih grup untuk melihat Source → Resolve IP.</p>
          </div>
          <CardContent className="space-y-3">
            <Field label="Cari IP Groups" hint="Pencarian tidak peka huruf besar/kecil.">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Contoh: W350" className="pl-9" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void searchGroups(); } }} />
                </div>
                <Button onClick={searchGroups} disabled={searching || checking}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Cari
                </Button>
              </div>
            </Field>
            {groupsError ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{groupsError}</span>
              </div>
            ) : null}
            <div className="flex items-center justify-between text-xs text-neutral-500">
              <span>{groups.length} hasil {groupsFetchedAt ? `• diperbarui ${fmtTime(groupsFetchedAt)}` : ""}</span>
              {groups.length > 0 ? <span className="text-emerald-700">Sumber: endpoint NetFlow via browser</span> : null}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Chrome Extension Bridge</h2>
          <p className="text-xs text-neutral-500">Bridge memanggil endpoint JSON yang sama dengan website NetFlow Analyzer melalui sesi browser yang sudah login, tanpa mengambil cookie/token.</p>
        </div>
        <CardContent className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 pl-5 text-xs text-neutral-600">
            <li>Pastikan extensions <code>extension/</code> terpasang (Load unpacked) dan halaman NetFlow Analyzer sudah dibuka serta login.</li>
            <li>Di popup extension, isi App URL dan Bridge Key, lalu gunakan tombol Cek Halaman / Baca IP Groups / Kirim IP Groups.</li>
            <li>Untuk Resolve IP, isi DeviceID dari hasil Baca IP Groups lalu Baca/Kirim Resolve IP.</li>
            <li>Kembali ke halaman ini, klik Refresh Koneksi lalu Cari atau Pilih grup.</li>
          </ol>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-neutral-50 p-3">
              <p className="text-xs text-neutral-500">App URL</p>
              <p className="mt-1 break-all font-mono text-xs">{typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}</p>
            </div>
            <div className="rounded-lg border border-line bg-neutral-50 p-3">
              <p className="text-xs text-neutral-500">Bridge Key {role !== "admin" ? "(admin only)" : ""}</p>
              <p className="mt-1 break-all font-mono text-xs">{bridgeKey || "Minta admin untuk melihat Bridge Key."}</p>
            </div>
          </div>
          {role === "admin" ? (
            <Button variant="outline" size="sm" onClick={async () => {
              await navigator.clipboard.writeText(`ASTRANET_BRIDGE_URL=${window.location.origin}\nASTRANET_BRIDGE_KEY=${bridgeKey}`);
            }}><Copy className="h-4 w-4" /> Salin Config Extension</Button>
          ) : null}
          <p className="text-xs text-neutral-500">Status koneksi mengikuti konfirmasi Wi-Fi CropAi atau hasil Cek Halaman dari extension bila server lokal tidak berada di jaringan intranet.</p>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold">Hasil IP Groups</h2>
          <p className="text-xs text-neutral-500">Pilih salah satu grup untuk membuka detail Source → Resolve IP.</p>
        </div>
        <CardContent className="p-0">
          {groups.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-neutral-500">
              {searching ? "Mencari IP Groups..." : "Belum ada hasil. Masukkan kata kunci lalu klik Cari."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">No.</th>
                    <th className="px-4 py-3 font-medium">Group Name</th>
                    <th className="px-4 py-3 font-medium">IN Speed</th>
                    <th className="px-4 py-3 font-medium">OUT Speed</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {groups.map((g, idx) => (
                    <tr key={`${g.id}-${idx}`} className={selected?.id === g.id && selected?.name === g.name ? "bg-neutral-50" : "hover:bg-neutral-50"}>
                      <td className="px-4 py-3 text-xs text-neutral-500">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-neutral-800">{g.name}</td>
                      <td className="px-4 py-3 text-xs text-neutral-600">{g.speedIn || "-"}</td>
                      <td className="px-4 py-3 text-xs text-neutral-600">{g.speedOut || "-"}</td>
                      <td className="px-4 py-3">
                        <Button size="sm" variant={selected?.id === g.id && selected?.name === g.name ? "default" : "outline"} onClick={() => { setSelected(g); setActiveTab("Source"); setActiveView("Resolve IP"); void loadResolveIp(g); }}>
                          <Globe className="h-4 w-4" /> Pilih
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Detail IP Group</h2>
              <p className="text-xs text-neutral-500">{selected ? selected.name : "Pilih IP Group untuk melihat detail."}</p>
            </div>
            {selected ? (
              <div className="flex items-center gap-2">
                <Badge tone="neutral">ID: {selected.id}</Badge>
                <Button variant="outline" size="sm" onClick={() => { setSelected(null); setRows([]); setRowsError(null); setRowsFetchedAt(null); }}>Kembali ke daftar</Button>
              </div>
            ) : null}
          </div>
          {selected ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {TABS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${activeTab === tab ? "border-black bg-black text-white" : "border-line bg-white text-neutral-600 hover:bg-neutral-50"}`}
                >
                  {tab}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <CardContent className="space-y-4">
          {!selected ? (
            <p className="text-sm text-neutral-500">Belum ada grup dipilih.</p>
          ) : activeTab !== "Source" ? (
            <div className="rounded-lg border border-dashed border-line bg-neutral-50 px-4 py-8 text-center text-sm text-neutral-500">
              Tab <span className="font-medium text-neutral-700">{activeTab}</span> belum diaktifkan pada implementasi awal. Fokus saat ini: <span className="font-medium text-neutral-700">Source → Resolve IP</span>.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {SOURCE_VIEWS.map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => { setActiveView(view); if (view === "Resolve IP" && selected) void loadResolveIp(selected); }}
                    className={`rounded-md border px-3 py-1.5 text-xs ${activeView === view ? "border-black bg-black text-white" : "border-line bg-white text-neutral-600 hover:bg-neutral-50"}`}
                  >
                    {view}
                  </button>
                ))}
                <div className="ml-auto flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => selected && loadResolveIp(selected)} disabled={rowsLoading}>
                    {rowsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh Data
                  </Button>
                </div>
              </div>

              {activeView !== "Resolve IP" ? (
                <div className="rounded-lg border border-dashed border-line bg-neutral-50 px-4 py-8 text-center text-sm text-neutral-500">
                  Tampilan <span className="font-medium text-neutral-700">Source → {activeView}</span> belum diaktifkan pada implementasi awal.
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-sm font-medium">Source → Resolve IP</p>
                      <p className="text-xs text-neutral-500">Data live dari endpoint NetFlow Analyzer untuk DeviceID grup yang dipilih.</p>
                    </div>
                    <div className="w-full sm:w-72">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                        <Input value={rowQuery} onChange={(e) => { setRowQuery(e.target.value); setPage(1); }} placeholder="Cari hostname/IP..." className="pl-9" />
                      </div>
                    </div>
                  </div>

                  {rowsError ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{rowsError}</span>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>{filteredRows.length} data {rowsFetchedAt ? `• diperbarui ${fmtTime(rowsFetchedAt)}` : ""}</span>
                    <span>{rowsFetchedAt ? "Sumber: endpoint NetFlow Analyzer (via browser)" : ""}</span>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-line">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-sm">
                        <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                          <tr>
                            <th className="px-4 py-3 font-medium">No.</th>
                            <th className="px-4 py-3 font-medium"><button type="button" className="hover:text-black" onClick={() => toggleSort("name")}>Name {sortKey === "name" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button></th>
                            <th className="px-4 py-3 font-medium"><button type="button" className="hover:text-black" onClick={() => toggleSort("traffic")}>Traffic {sortKey === "traffic" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button></th>
                            <th className="px-4 py-3 font-medium"><button type="button" className="hover:text-black" onClick={() => toggleSort("trafficPercent")}>% of Traffic {sortKey === "trafficPercent" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {rowsLoading ? (
                            <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-neutral-500"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Mengambil data Resolve IP...</span></td></tr>
                          ) : pageRows.length === 0 ? (
                            <tr><td colSpan={4} className="px-4 py-10 text-center text-sm text-neutral-500">Tidak ada data Resolve IP untuk ditampilkan.</td></tr>
                          ) : pageRows.map((r, i) => (
                            <tr key={`${r.name}-${i}`} className="hover:bg-neutral-50">
                              <td className="px-4 py-3 text-xs text-neutral-500">{(page - 1) * pageSize + i + 1}</td>
                              <td className="px-4 py-3 text-xs font-medium text-neutral-800">{r.name}</td>
                              <td className="px-4 py-3 text-xs text-neutral-600">{r.traffic || "-"}</td>
                              <td className="px-4 py-3 text-xs text-neutral-600">{r.trafficPercent || "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-neutral-500">
                      <span>Halaman {page}/{totalPages}</span>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Sebelumnya</Button>
                        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Berikutnya</Button>
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-neutral-400">Data ditampilkan apa adanya dari respons NetFlow Analyzer. Jika jumlah data tidak sesuai, Baca/Kirim Resolve IP lagi dari popup extension.</p>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
