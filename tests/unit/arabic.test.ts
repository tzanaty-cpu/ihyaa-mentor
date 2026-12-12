import { describe, expect, it } from "vitest";
import { normalizeArabic, tokens } from "@/server/content/arabic";
import { pickForDate, rankSayings } from "@/server/content/sayings";

describe("Arabic normalisation", () => {
  it("removes diacritics and folds letter variants", () => {
    expect(normalizeArabic("الصَّبْرُ مِفْتَاحُ الفَرَجِ")).toBe("الصبر مفتاح الفرج");
    expect(normalizeArabic("إيمان أمانة آخرة")).toBe("ايمان امانه اخره");
    expect(normalizeArabic("على")).toBe("علي");
  });

  it("drops the definite article and stopwords from tokens", () => {
    expect(tokens("في الصبر على البلاء")).toEqual(["صبر", "بلاء"]);
  });
});

describe("saying search", () => {
  const all = [
    { id: "1", text: "الصبر مفتاح كل خير", sourceBook: "وصيتي", sourceDetail: null, tags: ["صبر"] },
    { id: "2", text: "النية الصادقة تسبق العمل", sourceBook: "وصيتي", sourceDetail: null, tags: ["نية"] },
  ];

  it("ranks by keyword overlap, ignoring diacritics", () => {
    expect(rankSayings(all, "الصَّبر عند البلاء").map((s) => s.id)).toEqual(["1"]);
    expect(rankSayings(all, "نيه")).toHaveLength(1);
  });

  it("returns nothing for an empty or unrelated query", () => {
    expect(rankSayings(all, "في")).toEqual([]);
    expect(rankSayings(all, "سفر")).toEqual([]);
  });

  it("picks the same saying for everyone on a date and rotates daily", () => {
    expect(pickForDate(all, "2026-12-12")).toBe(pickForDate(all, "2026-12-12"));
    expect(pickForDate(all, "2026-12-12")).not.toBe(pickForDate(all, "2026-12-13"));
    expect(pickForDate([], "2026-12-12")).toBeUndefined();
  });
});
