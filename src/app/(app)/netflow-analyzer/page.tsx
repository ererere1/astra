import { requireUser } from "@/lib/session";
import { checkNetflowStatus } from "@/lib/services/netflow/analyzer";
import { ensureBridgeKey, getBridgeKeyForDisplay } from "@/lib/services/astranet";
import { PageHeader } from "@/components/page-header";
import { NetflowAnalyzerClient } from "./client";

export const dynamic = "force-dynamic";

export default async function NetflowAnalyzerPage() {
  const user = await requireUser();
  if (user.role === "admin") ensureBridgeKey();
  const bridgeKey = user.role === "admin" ? getBridgeKeyForDisplay() : "";
  const initialStatus = await checkNetflowStatus();
  return (
    <>
      <PageHeader
        title="NetFlow Analyzer"
        description="Network Traffic Monitoring & IP Group Analysis (data live dari NetFlow Analyzer Astra)."
      />
      <NetflowAnalyzerClient initialStatus={initialStatus} role={user.role} bridgeKey={bridgeKey} />
    </>
  );
}
