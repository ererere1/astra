"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  UserPlus,
  Users,
  Server,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type UserRow = {
  id: number;
  username: string;
  role: "admin" | "operator";
  name: string;
  active: boolean;
  createdAt: string;
};

type Environment = {
  database: string;
  databaseExists: boolean;
  workbook: string;
  workbookExists: boolean;
  chrome: string;
  node: string;
  assets: number;
  documents: number;
};

export function SettingsPanel({
  role,
  currentUser,
  initialSettings,
  initialUsers,
  environment,
}: {
  role: "admin" | "operator";
  currentUser: { id: number; username: string; name: string };
  initialSettings: Record<string, string>;
  initialUsers: UserRow[];
  environment: Environment | null;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings);
  const [users, setUsers] = useState(initialUsers);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [newUser, setNewUser] = useState({ username: "", name: "", role: "operator", password: "" });

  async function api(path: string, init: RequestInit, key: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(path, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Permintaan gagal");
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permintaan gagal");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function saveSettings() {
    const ok = await api(
      "/api/settings",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      },
      "settings",
    );
    if (ok) {
      setNotice("Pengaturan aplikasi disimpan.");
      router.refresh();
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi password tidak cocok");
      return;
    }
    const ok = await api(
      "/api/account/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current: currentPassword, next: newPassword }),
      },
      "password",
    );
    if (ok) {
      setNotice("Password berhasil diperbarui.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    const ok = await api(
      "/api/users",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUser),
      },
      "create-user",
    );
    if (ok) {
      setNotice(`Pengguna ${newUser.username} dibuat.`);
      setNewUser({ username: "", name: "", role: "operator", password: "" });
      const res = await fetch("/api/users", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
      router.refresh();
    }
  }

  async function patchUser(id: number, patch: Record<string, unknown>, key: string) {
    const ok = await api(
      `/api/users/${id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
      key,
    );
    if (ok) {
      setNotice("Data pengguna diperbarui.");
      const res = await fetch("/api/users", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
      router.refresh();
    }
  }

  async function resetPassword(user: UserRow) {
    const next = window.prompt(`Password baru untuk ${user.username} (minimal 8 karakter):`);
    if (!next) return;
    await patchUser(user.id, { password: next }, `pwd-${user.id}`);
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        {role === "admin" ? (
          <Card>
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <Server className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Identitas Aplikasi</h2>
                <p className="text-xs text-neutral-500">Tampil pada antarmuka dan dokumen.</p>
              </div>
            </div>
            <CardContent className="space-y-3">
              <Field label="Nama Aplikasi">
                <Input
                  value={settings.app_name || ""}
                  onChange={(e) => setSettings((s) => ({ ...s, app_name: e.target.value }))}
                />
              </Field>
              <Field label="Nama Perusahaan">
                <Input
                  value={settings.company_name || ""}
                  onChange={(e) => setSettings((s) => ({ ...s, company_name: e.target.value }))}
                />
              </Field>
              <Field label="Lokasi Default">
                <Input
                  value={settings.default_location || ""}
                  onChange={(e) => setSettings((s) => ({ ...s, default_location: e.target.value }))}
                />
              </Field>
              <Button onClick={saveSettings} disabled={busy !== null}>
                {busy === "settings" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Simpan Pengaturan
              </Button>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4">
            <KeyRound className="h-4 w-4" />
            <div>
              <h2 className="text-sm font-semibold">Keamanan Akun</h2>
              <p className="text-xs text-neutral-500">
                Login sebagai <span className="font-medium text-black">{currentUser.username}</span>
              </p>
            </div>
          </div>
          <CardContent>
            <form onSubmit={changePassword} className="space-y-3">
              <Field label="Password Saat Ini" required>
                <Input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </Field>
              <Field label="Password Baru" required hint="Minimal 8 karakter">
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
              <Field label="Konfirmasi Password Baru" required>
                <Input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </Field>
              <Button type="submit" disabled={busy !== null || !currentPassword || newPassword.length < 8}>
                {busy === "password" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Perbarui Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {environment ? (
        <Card>
          <div className="flex items-center gap-2 border-b border-line px-5 py-4">
            <Server className="h-4 w-4" />
            <div>
              <h2 className="text-sm font-semibold">Informasi Lingkungan</h2>
              <p className="text-xs text-neutral-500">Status teknis sistem.</p>
            </div>
          </div>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <InfoRow label="Database" value={environment.database} ok={environment.databaseExists} />
            <InfoRow label="Workbook Sumber" value={environment.workbook} ok={environment.workbookExists} />
            <InfoRow label="Chrome / PDF" value={environment.chrome} ok />
            <InfoRow label="Node.js" value={environment.node} ok />
            <InfoRow label="Total Aset" value={environment.assets.toLocaleString("id-ID")} ok />
            <InfoRow label="Total Dokumen" value={environment.documents.toLocaleString("id-ID")} ok />
          </CardContent>
        </Card>
      ) : null}

      {role === "admin" ? (
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <Users className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Manajemen Pengguna</h2>
                <p className="text-xs text-neutral-500">{users.length} akun terdaftar</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Username</th>
                    <th className="px-5 py-3 font-medium">Nama</th>
                    <th className="px-5 py-3 font-medium">Role</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-3 font-mono text-xs">{u.username}</td>
                      <td className="px-5 py-3 text-xs">{u.name || "-"}</td>
                      <td className="px-5 py-3">
                        <Select
                          value={u.role}
                          onChange={(e) => patchUser(u.id, { role: e.target.value }, `role-${u.id}`)}
                          className="h-8 w-32 text-xs"
                          disabled={busy !== null || u.id === currentUser.id}
                        >
                          <option value="operator">Operator</option>
                          <option value="admin">Administrator</option>
                        </Select>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={u.active ? "green" : "neutral"}>{u.active ? "Aktif" : "Nonaktif"}</Badge>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => resetPassword(u)}
                            className="text-xs font-medium text-neutral-500 hover:text-black"
                            disabled={busy !== null}
                          >
                            Reset password
                          </button>
                          <button
                            type="button"
                            onClick={() => patchUser(u.id, { active: !u.active }, `active-${u.id}`)}
                            className="text-xs font-medium text-neutral-500 hover:text-black"
                            disabled={busy !== null || u.id === currentUser.id}
                          >
                            {u.active ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <UserPlus className="h-4 w-4" />
              <div>
                <h2 className="text-sm font-semibold">Tambah Pengguna</h2>
                <p className="text-xs text-neutral-500">Buat akun operator atau administrator baru.</p>
              </div>
            </div>
            <CardContent>
              <form onSubmit={createUser} className="space-y-3">
                <Field label="Username" required>
                  <Input
                    value={newUser.username}
                    onChange={(e) => setNewUser((u) => ({ ...u, username: e.target.value }))}
                    placeholder="contoh: operator2"
                  />
                </Field>
                <Field label="Nama Lengkap">
                  <Input
                    value={newUser.name}
                    onChange={(e) => setNewUser((u) => ({ ...u, name: e.target.value }))}
                    placeholder="Nama tampilan"
                  />
                </Field>
                <Field label="Role" required>
                  <Select
                    value={newUser.role}
                    onChange={(e) => setNewUser((u) => ({ ...u, role: e.target.value }))}
                  >
                    <option value="operator">Operator</option>
                    <option value="admin">Administrator</option>
                  </Select>
                </Field>
                <Field label="Password" required hint="Minimal 8 karakter">
                  <Input
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
                    autoComplete="new-password"
                  />
                </Field>
                <Button type="submit" disabled={busy !== null || newUser.password.length < 8 || !newUser.username}>
                  {busy === "create-user" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                  Tambah Pengguna
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function InfoRow({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-1 break-all text-xs font-medium">{value}</p>
      <Badge tone={ok ? "green" : "red"} className="mt-2">
        {ok ? "OK" : "Tidak ditemukan"}
      </Badge>
    </div>
  );
}
