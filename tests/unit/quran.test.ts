import { describe, expect, it } from "vitest";
import { getVerses, QuranRangeError, verseCounts } from "@/server/content/quran";

describe("verified Quran text", () => {
  it("returns Al-Fatiha 1:1", async () => {
    const q = await getVerses(1, 1);
    expect(q.surahName).toBe("الفاتحة");
    expect(q.verses).toHaveLength(1);
    expect(q.verses[0]!.text.startsWith("بِسۡمِ")).toBe(true);
  });

  it("returns a range of consecutive verses (Ash-Sharh 94:5-6)", async () => {
    const q = await getVerses(94, 5, 6);
    expect(q.verses.map((v) => v.ayah)).toEqual([5, 6]);
  });

  it("has all 6,236 verses across 114 surahs", async () => {
    const counts = await verseCounts();
    expect(counts).toHaveLength(114);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(6236);
    expect(counts[1]).toBe(286); // Al-Baqarah
    expect(counts[113]).toBe(6); // An-Nas
  });

  it("rejects out-of-range and over-long quotes", async () => {
    await expect(getVerses(0, 1)).rejects.toBeInstanceOf(QuranRangeError);
    await expect(getVerses(114, 7)).rejects.toBeInstanceOf(QuranRangeError);
    await expect(getVerses(2, 1, 10)).rejects.toBeInstanceOf(QuranRangeError);
    await expect(getVerses(2, 5, 4)).rejects.toBeInstanceOf(QuranRangeError);
  });
});
