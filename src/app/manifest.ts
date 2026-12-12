import type { MetadataRoute } from "next";
import { appName } from "@/lib/app-config";

export default function manifest(): MetadataRoute.Manifest {
  const name = appName();
  return {
    name,
    short_name: name,
    description: "رفيق للتأمل والالتزام مستند إلى كتب الدكتور حسن عباس زكي",
    lang: "ar",
    dir: "rtl",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f4ee",
    theme_color: "#1f5f5b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
