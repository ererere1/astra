import { requireAdmin } from "@/lib/session";
import { listSignatures, listSlots } from "@/lib/services/signatures";
import { TEMPLATES } from "@/lib/documents/templates";
import { PageHeader } from "@/components/page-header";
import { SignatureManager } from "./manager";

export const dynamic = "force-dynamic";

export default async function SignaturesPage() {
  await requireAdmin();
  const signatures = listSignatures();
  const slots = listSlots();
  return (
    <>
      <PageHeader
        title="Tanda Tangan & Logo"
        description="Kelola gambar tanda tangan, logo, serta posisinya pada setiap template dokumen."
      />
      <SignatureManager
        signatures={signatures}
        slots={slots}
        templates={Object.values(TEMPLATES).map((t) => ({ key: t.key, label: t.label }))}
      />
    </>
  );
}
