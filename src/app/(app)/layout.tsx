import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <AppShell user={{ id: user.id, username: user.username, name: user.name, role: user.role }}>
      {children}
    </AppShell>
  );
}
