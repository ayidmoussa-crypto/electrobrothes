import type { Metadata } from "next";
import type { ReactNode } from "react";
import { siteUrl } from "@/lib/seo";
import { fontClasses } from "../fonts";
import "../globals.css";

// The back office is Arabic-only and never indexed.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "ElectroBrothers Admin", template: "%s | ElectroBrothers" },
  robots: { index: false, follow: false },
  // Same iPhone home-screen icon and name as the shop.
  // Listing icons here replaces the app/icon.svg file link, so the favicon is named again.
  icons: { icon: { url: "/icon.svg", type: "image/svg+xml" }, apple: "/apple-touch-icon.png" },
  other: { "apple-mobile-web-app-title": "ElectroBrothers" },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${fontClasses} h-full antialiased`}>
      <body className="min-h-full bg-warm-50">{children}</body>
    </html>
  );
}
