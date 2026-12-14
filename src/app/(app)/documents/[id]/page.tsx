import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, FileText, Printer } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getDocument } from "@/lib/services/documents";
import { templateByKey } from "@/lib/documents/templates";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatDateTime, formatBytes } from "@/lib/utils";
import { DocumentActions } from "./actions";

export const dynamic = "force-dynamic";

export default async function DocumentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = getDocument(Number(id));
  if (!doc) notFound();
  const template = templateByKey(doc.documentType);

  return (
    <>
      <PageHeader
        title={doc.ticket.ticketNumber}
        description={`${template?.label || doc.documentType} · dibuat ${formatDateTime(doc.createdAt)}`}
        actions={
          <>
            <Link href="/documents" className={buttonVariants({ variant: "outline" })}>
              <ArrowLeft className="h-4 w-4" /> Kembali
            </Link>
            <DocumentActions id={doc.id} ticketNumber={doc.ticket.ticketNumber} role={user.role} />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_1.35fr]">
        <div className="space-y-6">
          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold">Informasi Tiket</h2>
                <p className="text-xs text-neutral-500">Data yang tercetak pada dokumen</p>
              </div>
              <Badge tone={doc.status === "generated" ? "green" : "amber"}>
                {doc.status === "generated" ? "Selesai" : doc.status}
              </Badge>
            </div>
            <CardContent className="space-y-3 text-sm">
              <Info label="Jenis Dokumen" value={template?.label || doc.documentType} />
              <Info label="Tanggal Dokumen" value={formatDate(doc.ticket.documentDate)} />
              <Info label="Requester" value={doc.ticket.requester} />
              <Info label="From" value={[doc.ticket.fromCode, doc.ticket.fromName].filter(Boolean).join(" - ")} />
              <Info label="To" value={[doc.ticket.toCode, doc.ticket.toName].filter(Boolean).join(" - ")} />
              <Info label="Location" value={doc.ticket.location} />
              <Info label="Catatan" value={doc.ticket.notes} />
              <Info label="File" value={`${formatBytes(doc.fileSize)} · PDF`} />
              <Info label="Dibuat" value={formatDateTime(doc.createdAt)} />
              <Info label="Terakhir digenerate" value={formatDateTime(doc.generatedAt)} />
            </CardContent>
          </Card>

          <Card>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold">Daftar Aset</h2>
                <p className="text-xs text-neutral-500">{doc.assets.length} aset dalam dokumen ini</p>
              </div>
            </div>
            <CardContent className="p-0">
              <div className="divide-y divide-line">
                {doc.assets.map((a, i) => {
                  const snap = a.snapshot as Record<string, unknown>;
                  return (
                    <div key={a.id} className="px-5 py-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium">{a.tagId || "-"}</span>
                        <span className="text-xs text-neutral-400">#{i + 1}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-500">
                        {String(snap.asset_description || "-")}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-400">
                        <span>Asset: {String(snap.asset_number || "-")}</span>
                        <span>Serial: {String(snap.full_serial_number || snap.serial_number || "-")}</span>
                        <span>User: {a.userName || String(snap.email || "-")}</span>
                        {a.categoryDevice ? <span>Kategori: {a.categoryDevice}</span> : null}
                        {a.completeness ? <span>Kelengkapan: {a.completeness}</span> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Pratinjau PDF</h2>
                <p className="text-xs text-neutral-500">Dokumen siap cetak</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/api/documents/${doc.id}/html?print=1`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Printer className="h-4 w-4" /> Cetak
              </a>
              <a
                href={`/api/documents/${doc.id}/pdf?download=1`}
                className={buttonVariants({ size: "sm" })}
              >
                Unduh PDF
              </a>
            </div>
          </div>
          <div className="bg-neutral-100 p-3">
            <iframe
              title={`PDF ${doc.ticket.ticketNumber}`}
              src={`/api/documents/${doc.id}/pdf`}
              className="h-[72vh] w-full rounded-lg border border-line bg-white"
            />
          </div>
          <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-neutral-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Layout mengikuti template Excel asli (skala, margin, dan posisi tanda tangan).
          </div>
        </Card>
      </div>
    </>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-dashed border-line pb-2 last:border-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
      <span className="text-xs uppercase tracking-wide text-neutral-500">{label}</span>
      <span className="max-w-[62%] text-right font-medium">{value || "-"}</span>
    </div>
  );
}
