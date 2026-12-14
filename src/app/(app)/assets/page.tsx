import Link from "next/link";
import { Search, Boxes } from "lucide-react";
import { requireUser } from "@/lib/session";
import { assetCount, searchAssets } from "@/lib/services/assets";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AssetsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Number(typeof sp.page === "string" ? sp.page : "1") || 1;
  const result = searchAssets(q, page, 25);
  const total = q ? result.total : assetCount();
  const totalPages = Math.max(1, Math.ceil(total / result.pageSize));

  return (
    <>
      <PageHeader
        title="Pencarian Aset"
        description="Cari aset berdasarkan Tag ID, asset number, serial number, email pengguna, atau deskripsi."
      />

      <Card className="mb-4">
        <form className="flex flex-col gap-3 p-4 sm:flex-row" action="/assets">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              name="q"
              defaultValue={q}
              autoFocus
              placeholder="Contoh: IT000079858, 105000200661, DAVID.ALMIN@AI.ASTRA.CO.ID"
              className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          </div>
          <button className={buttonVariants()} type="submit">
            <Search className="h-4 w-4" /> Cari
          </button>
        </form>
      </Card>

      <div className="mb-3 flex items-center justify-between text-sm text-neutral-500">
        <span className="flex items-center gap-2">
          <Boxes className="h-4 w-4" />
          {total.toLocaleString("id-ID")} aset {q ? `cocok dengan "${q}"` : "terdaftar"}
        </span>
        <span>
          Halaman {result.page}/{totalPages}
        </span>
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          title="Aset tidak ditemukan"
          description={q ? "Coba kata kunci lain atau periksa ejaan Tag ID." : "Database aset masih kosong. Jalankan import data."}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Tag ID</th>
                  <th className="px-4 py-3 font-medium">Asset No</th>
                  <th className="px-4 py-3 font-medium">Serial</th>
                  <th className="px-4 py-3 font-medium">Deskripsi</th>
                  <th className="px-4 py-3 font-medium">User (Email)</th>
                  <th className="px-4 py-3 font-medium">Hostname</th>
                  <th className="px-4 py-3 font-medium">Warranty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((a) => (
                  <tr key={a.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium">{a.tag_id || "-"}</td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{a.asset_number || "-"}</td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-600">{a.full_serial_number || a.serial_number || "-"}</td>
                    <td className="max-w-[320px] px-4 py-3">
                      <span className="line-clamp-2 text-xs text-neutral-700">{a.asset_description || "-"}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{a.email || "-"}</td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{a.hostname || "-"}</td>
                    <td className="px-4 py-3 text-xs text-neutral-600">{a.warranty_end ? formatDate(a.warranty_end) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3 text-xs">
            <PageLink page={page - 1} disabled={page <= 1} q={q} label="Sebelumnya" />
            <PageLink page={page + 1} disabled={page >= totalPages} q={q} label="Berikutnya" />
          </div>
        </Card>
      )}
    </>
  );
}

function PageLink({ page, disabled, q, label }: { page: number; disabled: boolean; q: string; label: string }) {
  if (disabled) {
    return <span className="rounded-md border border-line px-3 py-1.5 text-neutral-300">{label}</span>;
  }
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  params.set("page", String(page));
  return (
    <Link href={`/assets?${params.toString()}`} className="rounded-md border border-line px-3 py-1.5 hover:bg-neutral-50">
      {label}
    </Link>
  );
}
