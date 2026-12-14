import Link from "next/link";
import {
  Boxes,
  FileCheck2,
  FilePlus2,
  Files,
  Search,
  TrendingUp,
  ArrowUpRight,
  CalendarClock,
} from "lucide-react";
import { requireUser } from "@/lib/session";
import { dashboardStats } from "@/lib/services/documents";
import { templateByKey } from "@/lib/documents/templates";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const stats = dashboardStats();
  const today = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <>
      <PageHeader
        title={`Selamat datang, ${user.name.split(" ")[0]}`}
        description={`Ringkasan operasional serah terima aset. ${today}.`}
        actions={
          <>
            <Link href="/assets" className={buttonVariants({ variant: "outline" })}>
              <Search className="h-4 w-4" /> Cari Aset
            </Link>
            <Link href="/documents/new" className={buttonVariants()}>
              <FilePlus2 className="h-4 w-4" /> Buat Dokumen
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Aset" value={stats.totalAssets} icon={Boxes} hint="Data aset terdaftar" />
        <StatCard label="Dokumen Hari Ini" value={stats.todayDocuments} icon={FileCheck2} hint="BAST dibuat hari ini" accent />
        <StatCard label="Total Dokumen" value={stats.totalDocuments} icon={Files} hint="Seluruh dokumen tersimpan" />
        <StatCard label="Total Tiket" value={stats.totalTickets} icon={TrendingUp} hint="Tiket serah terima" />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">Dokumen Terbaru</h2>
              <p className="text-xs text-neutral-500">Aktivitas BAST terakhir</p>
            </div>
            <Link href="/documents" className="text-xs font-medium text-neutral-500 hover:text-black">
              Lihat semua
            </Link>
          </div>
          <CardContent className="p-0">
            {stats.recent.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="Belum ada dokumen"
                  description="Dokumen yang Anda buat akan tampil di sini."
                  action={
                    <Link href="/documents/new" className={buttonVariants({ size: "sm" })}>
                      Buat Dokumen
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-line">
                {stats.recent.map((doc) => {
                  const template = templateByKey(doc.documentType);
                  return (
                    <Link
                      key={doc.id}
                      href={`/documents/${doc.id}`}
                      className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-neutral-50"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-white">
                        <FileCheck2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{doc.ticketNumber}</p>
                        <p className="truncate text-xs text-neutral-500">
                          {template?.label || doc.documentType} &middot; {doc.requester}
                        </p>
                      </div>
                      <div className="hidden text-right sm:block">
                        <p className="text-xs text-neutral-500">{formatDate(doc.documentDate)}</p>
                        <p className="text-[11px] text-neutral-400">{doc.assetCount} aset</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-neutral-300" />
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">Aksi Cepat</h2>
              <p className="text-xs text-neutral-500">Alur kerja yang sering digunakan</p>
            </div>
            <CardContent className="space-y-2">
              <QuickLink href="/documents/new" icon={FilePlus2} label="Buat BAST baru" hint="Pilih jenis dokumen dan aset" />
              <QuickLink href="/documents" icon={Files} label="Riwayat dokumen" hint="Lihat, cetak, dan kelola dokumen" />
              <QuickLink href="/assets" icon={Search} label="Pencarian aset" hint="Cari berdasarkan Tag ID atau serial" />
              <QuickLink href="/signatures" icon={CalendarClock} label="Kelola tanda tangan" hint="Perbarui tanda tangan dokumen" />
            </CardContent>
          </Card>

          <Card>
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">Status Sistem</h2>
            </div>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">Database aset</span>
                <Badge tone="green">Terhubung</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">Dokumen tersimpan</span>
                <span className="font-medium">{stats.totalDocuments}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">Tiket hari ini</span>
                <span className="font-medium">{stats.todayTickets}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">Terakhir diperbarui</span>
                <span className="text-xs text-neutral-400">{formatDateTime(new Date().toISOString())}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  accent,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
  accent?: boolean;
}) {
  return (
    <Card className={accent ? "border-black bg-black text-white" : undefined}>
      <CardContent className="flex items-start justify-between">
        <div>
          <p className={accent ? "text-xs uppercase tracking-wide text-white/60" : "text-xs uppercase tracking-wide text-neutral-500"}>
            {label}
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight">{value.toLocaleString("id-ID")}</p>
          <p className={accent ? "mt-1 text-xs text-white/50" : "mt-1 text-xs text-neutral-400"}>{hint}</p>
        </div>
        <span
          className={
            accent
              ? "flex h-10 w-10 items-center justify-center rounded-lg bg-white/10"
              : "flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-neutral-50"
          }
        >
          <Icon className="h-5 w-5" />
        </span>
      </CardContent>
    </Card>
  );
}

function QuickLink({
  href,
  icon: Icon,
  label,
  hint,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:border-line hover:bg-neutral-50"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block truncate text-xs text-neutral-500">{hint}</span>
      </span>
    </Link>
  );
}
