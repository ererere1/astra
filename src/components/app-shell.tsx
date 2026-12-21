"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FilePlus2,
  Files,
  Search,
  PenLine,
  UploadCloud,
  Settings,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  ClipboardList,
  History,
  Inbox,
  Network,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type NavItem = {
  href: string;
  label: string;
  operatorLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  admin?: boolean;
};

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/documents/new", label: "Buat Dokumen", icon: FilePlus2 },
  { href: "/documents", label: "Riwayat Dokumen", icon: Files },
  { href: "/assets", label: "Pencarian Aset", icon: Search },
  { href: "/astranet-inbox", label: "Astranet Inbox", icon: Inbox },
  { href: "/netflow-analyzer", label: "NetFlow Analyzer", icon: Network },
  { href: "/signatures", label: "Tanda Tangan", icon: PenLine, admin: true },
  { href: "/import", label: "Import Data", icon: UploadCloud, admin: true },
  { href: "/audit", label: "Audit Log", icon: ClipboardList, admin: true },
  { href: "/settings", label: "Pengaturan", operatorLabel: "Akun Saya", icon: Settings },
];

export function AppShell({
  user,
  children,
}: {
  user: { id: number; username: string; name: string; role: "admin" | "operator" };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const items = NAV.filter((item) => !item.admin || user.role === "admin").map((item) => ({
    ...item,
    label: user.role === "operator" && item.operatorLabel ? item.operatorLabel : item.label,
  }));

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="hidden border-r border-line bg-white lg:flex lg:flex-col">
        <Brand />
        <nav className="flex-1 space-y-1 px-3 py-4">
          {items.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
          ))}
        </nav>
        <UserBox user={user} onLogout={logout} busy={busy} />
      </aside>

      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
          <button
            aria-label="Buka menu"
            className="rounded-lg border border-line p-2"
            onClick={() => setOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-black text-[10px] font-bold text-white">
              AI
            </span>
            ASTRA Asset Delivery
          </div>
          <div className="h-9 w-9" />
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
        <footer className="border-t border-line px-6 py-4 text-xs text-neutral-400">
          ASTRA Asset Delivery Management System &middot; Internal Use Only
        </footer>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 flex h-full w-72 flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-black text-[10px] font-bold text-white">
                  AI
                </span>
                Menu
              </div>
              <button aria-label="Tutup menu" onClick={() => setOpen(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 px-3 py-4" onClick={() => setOpen(false)}>
              {items.map((item) => (
                <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} />
              ))}
            </nav>
            <UserBox user={user} onLogout={logout} busy={busy} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Brand() {
  return (
    <div className="border-b border-line px-5 py-5">
      <Link href="/" className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-black text-xs font-bold tracking-tight text-white">
          AI
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-bold uppercase tracking-wide">ASTRA</span>
          <span className="block text-[11px] uppercase tracking-[0.18em] text-neutral-500">
            Asset Delivery
          </span>
        </span>
      </Link>
    </div>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
        active ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-100 hover:text-black",
      )}
    >
      <Icon className="h-4 w-4" />
      <span>{item.label}</span>
    </Link>
  );
}

function UserBox({
  user,
  onLogout,
  busy,
}: {
  user: { username: string; name: string; role: "admin" | "operator" };
  onLogout: () => void;
  busy: boolean;
}) {
  return (
    <div className="border-t border-line px-4 py-4">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-sm font-semibold uppercase">
          {(user.name || user.username).slice(0, 1)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{user.name || user.username}</p>
          <p className="flex items-center gap-1 text-xs text-neutral-500">
            {user.role === "admin" ? <ShieldCheck className="h-3 w-3" /> : <History className="h-3 w-3" />}
            {user.role === "admin" ? "Administrator" : "Operator"}
          </p>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full justify-start text-neutral-600"
        onClick={onLogout}
        disabled={busy}
      >
        <LogOut className="h-4 w-4" />
        {busy ? "Keluar..." : "Keluar"}
      </Button>
    </div>
  );
}
