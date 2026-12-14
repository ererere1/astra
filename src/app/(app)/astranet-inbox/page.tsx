import { requireUser } from "@/lib/session";
import { getBridgeKeyForDisplay, ensureBridgeKey, listAstranetMessages } from "@/lib/services/astranet";
import { listMonitoringTickets } from "@/lib/services/monitoring";
import { PageHeader } from "@/components/page-header";
import { AstranetInboxClient } from "./client";

export const dynamic = "force-dynamic";

export default async function AstranetInboxPage() {
  const user = await requireUser();
  if (user.role === "admin") ensureBridgeKey();
  const bridgeKey = user.role === "admin" ? getBridgeKeyForDisplay() : "";
  const messages = listAstranetMessages({ limit: 50 });
  const tickets = listMonitoringTickets({ limit: 20 });
  return (
    <>
      <PageHeader
        title="Astranet Inbox"
        description="Ambil tiket dari inbox Astranet (via Chrome extension), cocokkan Tag ID ke database aset, lalu generate dokumen monitoring."
      />
      <AstranetInboxClient
        role={user.role}
        bridgeKey={bridgeKey}
        initialMessages={messages}
        initialTickets={tickets}
      />
    </>
  );
}
