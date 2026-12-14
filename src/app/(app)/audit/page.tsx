import { Search } from "lucide-react";
import { requireAdmin } from "@/lib/session";
import { getDb, toNum, toStr } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const db = getDb();
  const rows = q
    ? db
        .prepare(
          "SELECT * FROM audit_log WHERE action LIKE ? OR username LIKE ? OR entity_type LIKE ? ORDER BY id DESC LIMIT 300",
        )
        .all(`%${q}%`, `%${q}%`, `%${q}%`)
    : db.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT 300").all();

  return (
    <>
      <PageHeader title="Audit Log" description="Jejak aktivitas pengguna dan perubahan data penting." />
      <Card className="mb-4">
        <form className="flex flex-col gap-3 p-4 sm:flex-row" action="/audit">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Cari aksi, username, atau entitas..."
              className="h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-sm focus:border-black focus:outline-none focus:ring-1 focus:ring-black"
            />
          </div>
          <button className="h-10 rounded-lg bg-black px-4 text-sm font-medium text-white hover:bg-neutral-800" type="submit">
            Cari
          </button>
        </form>
      </Card>

      {rows.length === 0 ? (
        <EmptyState title="Belum ada aktivitas" description="Audit log akan terisi saat pengguna menggunakan sistem." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Waktu</th>
                  <th className="px-5 py-3 font-medium">User</th>
                  <th className="px-5 py-3 font-medium">Aksi</th>
                  <th className="px-5 py-3 font-medium">Entitas</th>
                  <th className="px-5 py-3 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => {
                  const details = toStr(row.details);
                  return (
                    <tr key={toNum(row.id)} className="hover:bg-neutral-50">
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-neutral-500">
                        {formatDateTime(String(row.created_at))}
                      </td>
                      <td className="px-5 py-3 text-xs">{toStr(row.username) || "-"}</td>
                      <td className="px-5 py-3">
                        <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px]">{String(row.action)}</code>
                      </td>
                      <td className="px-5 py-3 text-xs text-neutral-600">
                        {toStr(row.entity_type) || "-"}
                        {row.entity_id ? ` #${row.entity_id}` : ""}
                      </td>
                      <td className="max-w-[340px] px-5 py-3 text-xs text-neutral-500">
                        <span className="line-clamp-2 break-all">{details || "-"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
