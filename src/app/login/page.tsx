import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/");
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-black p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-sm font-bold text-black">
            AI
          </span>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide">ASTRA INTERNATIONAL</p>
            <p className="text-xs tracking-[0.2em] text-white/50">ASSET DELIVERY</p>
          </div>
        </div>
        <div className="max-w-md space-y-6">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            Serah terima aset yang cepat, rapi, dan terdokumentasi.
          </h1>
          <p className="text-sm leading-relaxed text-white/60">
            Kelola BAST, pencarian Tag ID, hingga cetak dokumen PDF dalam satu alur kerja.
            Menggantikan proses VLOOKUP manual dengan data yang konsisten.
          </p>
          <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-xs text-white/60">
            <div>
              <p className="text-2xl font-semibold text-white">4</p>
              <p>Jenis BAST</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-white">80K+</p>
              <p>Data Aset</p>
            </div>
            <div>
              <p className="text-2xl font-semibold text-white">PDF</p>
              <p>Siap Cetak</p>
            </div>
          </div>
        </div>
        <p className="text-xs text-white/40">
          &copy; {new Date().getFullYear()} PT Astra International, Tbk. Internal use only.
        </p>
      </div>

      <div className="flex items-center justify-center bg-white px-6 py-12">
        <LoginForm />
      </div>
    </div>
  );
}
