import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/page-header";
import { NewDocumentWizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function NewDocumentPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader
        title="Buat Dokumen BAST"
        description="Pilih jenis dokumen, isi detail tiket, lalu tambahkan aset berdasarkan Tag ID."
      />
      <NewDocumentWizard defaultRequester={user.name} />
    </>
  );
}
