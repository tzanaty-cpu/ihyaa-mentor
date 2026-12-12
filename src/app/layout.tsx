import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { quranFont, readingFont, uiFont } from "./fonts";
import { ServiceWorkerRegistrar } from "@/components/service-worker-registrar";
import { appName as getAppName } from "@/lib/app-config";
import "./globals.css";

const appName = getAppName();

export const metadata: Metadata = {
  title: { default: appName, template: `%s · ${appName}` },
  description: "مرشد بالذكاء الاصطناعي يستلهم سيرة الدكتور حسن عباس زكي وكتبه",
  applicationName: appName,
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: appName, statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  robots: { index: false, follow: false },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1f5f5b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render every page per request so each response gets its own CSP nonce.
  await connection();
  return (
    <html lang="ar" dir="rtl" className={`${uiFont.variable} ${readingFont.variable} ${quranFont.variable}`}>
      <body>
        {children}
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
