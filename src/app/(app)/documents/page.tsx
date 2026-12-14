import Link from "next/link";
import { FileText, Filter, Search } from "lucide-react";
import { requireUser } from "@/lib/session";
import { listDocuments } from "@/lib/services/documents";
import { DOCUMENT_TYPES, templateByKey } from "@/lib/documents/templates";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function DocumentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const type = typeof sp.type === "string" ? sp.type : "";
  const dateFrom = typeof sp.dateFrom === "string" ? sp.dateFrom : "";
  const dateTo = typeof sp.dateTo === "string" ? sp.dateTo : "";
  const page = Number(typeof sp.page === "string" ? sp.page : "1") || 1;
  const result = listDocuments({ q, type, dateFrom, dateTo, page, pageSize: 20 });
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <>
      <PageHeader
        title="Riwayat Dokumen"
        description="Semua BAST yang telah dibuat, lengkap dengan status dan pratinjau PDF."
        actions={
          <Link href="/documents/new" className={buttonVariants()}>
            <FileText className="h-4 w-4" /> Buat Dokumen
          </Link>
        }
      />

      <Card className="mb-4">
        <form className="grid gap-3 p-4 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto]" action="/documents">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Cari tiket, requester, tujuan..."
              className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          </div>
          <select
            name="type"
            defaultValue={type}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          >
            <option value="">Semua jenis</option>
            {DOCUMENT_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.shortLabel}
              </option>
            ))}
          </select>
          <input
            type="date"
            name="dateFrom"
            defaultValue={dateFrom}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
          <input
            type="date"
            name="dateTo"
            defaultValue={dateTo}
            className="h-10 rounded-lg border border-line bg-white px-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
          />
          <button className={buttonVariants({ variant: "outline" })} type="submit">
            <Filter className="h-4 w-4" /> Filter
          </button>
        </form>
      </Card>

      {result.items.length === 0 ? (
        <EmptyState
          title="Tidak ada dokumen"
          description="Ubah filter atau buat dokumen baru."
          action={
            <Link href="/documents/new" className={buttonVariants({ size: "sm" })}>
              Buat Dokumen
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Tiket</th>
                  <th className="px-5 py-3 font-medium">Jenis</th>
                  <th className="px-5 py-3 font-medium">Requester</th>
                  <th className="px-5 py-3 font-medium">Tanggal</th>
                  <th className="px-5 py-3 font-medium">Aset</th>
                  <th className="px-5 py-3 font-medium">Dibuat</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.items.map((doc) => {
                  const template = templateByKey(doc.documentType);
                  return (
                    <tr key={doc.id} className="hover:bg-neutral-50">
                      <td className="px-5 py-3">
                        <Link href={`/documents/${doc.id}`} className="font-medium hover:underline">
                          {doc.ticketNumber}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-neutral-600">{template?.shortLabel || doc.documentType}</td>
                      <td className="px-5 py-3 text-neutral-600">{doc.requester}</td>
                      <td className="px-5 py-3 text-neutral-600">{formatDate(doc.documentDate)}</td>
                      <td className="px-5 py-3 text-neutral-600">{doc.assetCount}</td>
                      <td className="px-5 py-3 text-neutral-500">{formatDateTime(doc.createdAt)}</td>
                      <td className="px-5 py-3">
                        <Badge tone={doc.status === "generated" ? "green" : "amber"}>
                          {doc.status === "generated" ? "Selesai" : doc.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link
                          href={`/documents/${doc.id}`}
                          className="text-xs font-medium text-neutral-500 hover:text-black"
                        >
                          Detail
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-neutral-500">
            <span>
              {result.total.toLocaleString("id-ID")} dokumen &middot; halaman {result.page}/{totalPages}
            </span>
            <div className="flex gap-2">
              <PageLink page={page - 1} disabled={page <= 1} sp={sp} label="Sebelumnya" />
              <PageLink page={page + 1} disabled={page >= totalPages} sp={sp} label="Berikutnya" />
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

function PageLink({
  page,
  disabled,
  sp,
  label,
}: {
  page: number;
  disabled: boolean;
  sp: Record<string, string | string[] | undefined>;
  label: string;
}) {
  if (disabled) {
    return <span className="rounded-md border border-line px-3 py-1.5 text-neutral-300">{label}</span>;
  }
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string" && v) params.set(k, v);
  }
  params.set("page", String(page));
  return (
    <Link href={`/documents?${params.toString()}`} className="rounded-md border border-line px-3 py-1.5 hover:bg-neutral-50">
      {label}
    </Link>
  );
}
