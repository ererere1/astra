import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ASTRA Asset Delivery",
  description: "Sistem manajemen serah terima aset PT Astra International, Tbk.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-full bg-canvas text-ink">{children}</body>
    </html>
  );
}
