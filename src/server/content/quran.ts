import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Verified Quran text. Source: the `quran-json` package (Uthmani text from
 * The Noble Qur'an Encyclopedia, quranenc.com), bundled with the app so a
 * verse is never typed from a model's memory and no network call is needed.
 */
type Chapter = { id: number; name: string; total_verses: number; verses: { id: number; text: string }[] };

export const MAX_VERSES_PER_QUOTE = 5;

let chapters: Chapter[] | undefined;

async function load(): Promise<Chapter[]> {
  if (!chapters) {
    // Resolved from the project root; next.config.ts adds this file to the server trace.
    const file = path.join(process.cwd(), "node_modules", "quran-json", "dist", "quran.json");
    chapters = JSON.parse(await readFile(file, "utf8")) as Chapter[];
  }
  return chapters;
}

export type QuranQuote = {
  surah: number;
  surahName: string;
  fromAyah: number;
  toAyah: number;
  verses: { ayah: number; text: string }[];
};

export class QuranRangeError extends Error {}

export async function getVerses(surah: number, fromAyah: number, toAyah = fromAyah): Promise<QuranQuote> {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) throw new QuranRangeError("Surah must be 1 to 114");
  const chapter = (await load())[surah - 1];
  if (!chapter) throw new QuranRangeError("Surah not found");
  if (!Number.isInteger(fromAyah) || !Number.isInteger(toAyah)) throw new QuranRangeError("Ayah numbers must be integers");
  if (fromAyah < 1 || toAyah < fromAyah || toAyah > chapter.total_verses) {
    throw new QuranRangeError(`Surah ${surah} (${chapter.name}) has ayahs 1 to ${chapter.total_verses}`);
  }
  if (toAyah - fromAyah + 1 > MAX_VERSES_PER_QUOTE) {
    throw new QuranRangeError(`At most ${MAX_VERSES_PER_QUOTE} verses per quote`);
  }
  const verses = chapter.verses
    .filter((v) => v.id >= fromAyah && v.id <= toAyah)
    .map((v) => ({ ayah: v.id, text: v.text }));
  return { surah, surahName: chapter.name, fromAyah, toAyah, verses };
}

/** Number of ayahs in each surah, index 0 = Al-Fatiha. */
export async function verseCounts(): Promise<number[]> {
  return (await load()).map((c) => c.verses.length);
}
