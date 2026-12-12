import { Amiri_Quran, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from "next/font/google";

export const uiFont = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui",
  display: "swap",
});

export const readingFont = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "600"],
  variable: "--font-naskh",
  display: "swap",
});

/** Renders the Uthmani script's small marks (ۡ ٰ ۚ) correctly. */
export const quranFont = Amiri_Quran({
  subsets: ["arabic"],
  weight: "400",
  variable: "--font-quran-face",
  display: "swap",
});
