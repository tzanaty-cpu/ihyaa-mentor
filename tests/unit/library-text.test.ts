import { describe, expect, it } from "vitest";
import {
  arabicWordShare,
  chapterInHeader,
  chunkBook,
  cleanLine,
  detectPageOffset,
  exclusionReason,
  pageLabel,
  pageNumberOf,
  similar,
} from "@/lib/library-text";
import { indexText, libraryTerms, stem } from "@/server/library/terms";
import { normalizeArabic } from "@/server/content/arabic";

const PROSE =
  "اعلم أيها القارئ أن الشريعة هي الباب واللباب وبها يكشف الحجاب ويهدى العبد إلى الصواب والشريعة أقسام ثلاثة أمر ونهي وقصص وتوحيد فالأمر بالإسلام والإيمان والإحسان";

describe("cleanLine", () => {
  it("strips scanner noise at the edges and reads a lone guillemet as a comma", () => {
    expect(cleanLine("/ فالفرائض » الفرائض أقمها في أوقاتها /")).toBe(
      "فالفرائض، الفرائض أقمها في أوقاتها",
    );
    expect(cleanLine("ا وكمال وخشوع أدها 7")).toBe("وكمال وخشوع أدها");
  });
  it("keeps the conjunction و at a line edge", () => {
    expect(cleanLine("الصبر و")).toBe("الصبر و");
  });
  it("drops speckle lines and lines without Arabic", () => {
    expect(cleanLine(".مج ا اا يا اا نح")).toBe("");
    expect(cleanLine("© ® 12 --")).toBe("");
  });
});

describe("page numbers", () => {
  it("reads a bare number, either digit order, and a number ending a running header", () => {
    expect(pageNumberOf("٢٣")).toEqual([23, 32]);
    expect(pageNumberOf("- 7 -")).toEqual([7]);
    expect(pageNumberOf("تنبيه التلميذ المحتاج الفصل الأول 29")).toEqual([
      29, 92,
    ]);
    expect(pageNumberOf("هذا سطر عادي من الكتاب")).toBeNull();
  });
  it("detects a consistent offset between printed and PDF pages", () => {
    const pages = Array.from({ length: 30 }, (_, i) => ({
      pdfPage: i + 1,
      text: `${PROSE}\n\n${i + 1 - 4}`,
    }));
    expect(detectPageOffset(pages)).toBe(-4);
    expect(
      detectPageOffset(pages.map((p) => ({ ...p, text: PROSE }))),
    ).toBeNull();
  });
  it("labels pages by printed number when known", () => {
    expect(pageLabel({ printedPage: 12, pdfPage: 16 })).toBe("ص 12");
    expect(pageLabel({ printedPage: null, pdfPage: 16 })).toBe("صفحة الملف 16");
  });
});

describe("chapters", () => {
  it("finds the chapter inside a running header", () => {
    expect(
      chapterInHeader(
        "تنبيه التلميذ المحتاج الفصل الأول: من فضائل العلم بالشريعة 9",
      ),
    ).toBe("الفصل الأول: من فضائل العلم بالشريعة");
  });
  it("tells different chapters apart but forgives one misread letter", () => {
    expect(
      similar(
        "الفصل الثالث: فى فضائل علم الحقيقة",
        "الفصل الثالك: هي فضائل غلم الحقيفة",
      ),
    ).toBe(true);
    expect(
      similar(
        "الفصل الأول: من فضائل العلم بالشريعة",
        "الفصل الثاني: في فضائل العلم بالطريقة",
      ),
    ).toBe(false);
  });
});

describe("chunkBook", () => {
  const pages = [
    { pdfPage: 1, text: `الفصل الأول\nفي فضائل العلم\n\n${PROSE}\n${PROSE}` },
    { pdfPage: 2, text: `${PROSE}\n\nالفصل الثاني\n\n${PROSE}` },
  ];
  it("gives every passage one chapter and one page, with the subtitle joined to the chapter", () => {
    const { chunks } = chunkBook(pages);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]).toMatchObject({
      chapter: "الفصل الأول: في فضائل العلم",
      pdfPage: 1,
    });
    expect(
      chunks.find(
        (c) => c.pdfPage === 2 && c.chapter === "الفصل الأول: في فضائل العلم",
      ),
    ).toBeTruthy();
    expect(chunks.at(-1)).toMatchObject({
      chapter: "الفصل الثاني",
      pdfPage: 2,
    });
    expect(chunks.map((c) => c.seq)).toEqual(chunks.map((_, i) => i));
  });
  it("removes a running header repeated on every page", () => {
    const withHeader = Array.from({ length: 5 }, (_, i) => ({
      pdfPage: i + 1,
      text: `أنوار الشريعة ومعارج الحقيقة\n\n${PROSE}`,
    }));
    const { chunks } = chunkBook(withHeader, {
      bookTitle: "أنوار الشريعة ومعارج الحقيقة",
    });
    expect(chunks.every((c) => !c.text.includes("ومعارج"))).toBe(true);
  });
  it("splits a long page into passages of bounded size", () => {
    const long = Array.from({ length: 12 }, () => PROSE + ".").join(" ");
    const { chunks } = chunkBook([{ pdfPage: 1, text: long }]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks)
      expect(c.text.split(/\s+/).length).toBeLessThanOrEqual(260);
  });
});

describe("exclusions", () => {
  const terms = ["الطب البديل", "الشاكرات"].map(normalizeArabic);
  it("leaves out excluded page ranges and alternative-medicine terms", () => {
    expect(
      exclusionReason(
        { pdfPage: 120, normalized: "اي نص" },
        [{ from: 110, to: 130, reason: "energy healing" }],
        terms,
      ),
    ).toBe("energy healing");
    expect(
      exclusionReason(
        { pdfPage: 5, normalized: normalizeArabic("وفي الطب البديل يقال") },
        [],
        terms,
      ),
    ).toBe("term: الطب البديل");
    expect(
      exclusionReason(
        { pdfPage: 5, normalized: normalizeArabic("وبالشاكرات") },
        [],
        terms,
      ),
    ).toBe("term: الشاكرات");
    expect(
      exclusionReason(
        { pdfPage: 5, normalized: normalizeArabic("الشاكراتية") },
        [],
        terms,
      ),
    ).toBeNull(); // whole words only
    expect(
      exclusionReason(
        { pdfPage: 5, normalized: normalizeArabic("والشاكرات سبع") },
        [],
        terms,
      ),
    ).toBe("term: الشاكرات");
    expect(
      exclusionReason(
        { pdfPage: 5, normalized: normalizeArabic("الصبر مفتاح الفرج") },
        [],
        terms,
      ),
    ).toBeNull();
  });
});

describe("library terms", () => {
  it("stems the article and attached particles, keeps الله whole, drops function words", () => {
    expect(stem("والصبر")).toBe("صبر");
    expect(stem("بالله")).toBe("الله");
    expect(libraryTerms("أنا عايز أتعلم الصبر على البلاء")).toEqual(["صبر", "بلاء"]);
  });
  it("indexes with the same reduction as queries", () => {
    expect(indexText("والصبر على البلاء")).toBe("صبر بلاء");
  });
});

import { parseKeywords } from "@/server/library/query-expander";
import { variants } from "@/server/library/terms";

describe("query expansion and variants", () => {
  it("keeps only short Arabic keywords from the model's answer", () => {
    expect(parseKeywords("الخشوع، حضور القلب، الصلاة\nملاحظة: هذه كلمات مقترحة لك للبحث في الكتب")).toEqual(["الخشوع", "حضور القلب", "الصلاة"]);
    expect(parseKeywords("")).toEqual([]);
  });
  it("tries the word without an attached suffix, and ة for ت", () => {
    expect(variants("قلبي")).toContain("قلب");
    expect(variants("صلاتي")).toContain("صلاه");
    expect(variants("اصبر")).toContain("صبر");
  });
});

describe("sections from the manifest", () => {
  it("labels passages by page and drops each page's header line", () => {
    const pages = [
      { pdfPage: 5, text: `لمحة تاريخية 3\n\n${PROSE}` },
      { pdfPage: 6, text: `العولمة أين نحن منها 4\n\n${PROSE}` },
    ];
    const { chunks } = chunkBook(pages, { sections: [{ from: 1, title: "لمحة تاريخية" }, { from: 6, title: "العولمة.. أين نحن منها؟" }] });
    expect(chunks.map((c) => [c.pdfPage, c.chapter])).toEqual([
      [5, "لمحة تاريخية"],
      [6, "العولمة.. أين نحن منها؟"],
    ]);
    expect(chunks.every((c) => !c.text.includes("العولمة") && !c.text.includes("لمحة"))).toBe(true);
  });
});

describe("arabicWordShare", () => {
  it("is high for prose and low for index pages and scan noise", () => {
    expect(arabicWordShare("والصبر على البلاء مفتاح الفرج، فمن صبر نال.")).toBe(1);
    expect(arabicWordShare("صلاة الرغائب 1 1 اا 111 00000 ز ز [ز")).toBeLessThan(0.6);
    expect(arabicWordShare("")).toBe(0);
  });
});
