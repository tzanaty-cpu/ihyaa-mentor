import { describe, expect, it } from "vitest";
import { contextBlock, promptVersion, REFERENCE_FILES, systemBlocks } from "@/server/mentor/prompt";

describe("system prompt", () => {
  it("is MENTOR.md, then each reference under its header, then the app rules, cached for an hour", async () => {
    const blocks = await systemBlocks();
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.cache_control).toEqual({ type: "ephemeral", ttl: "1h" });
    const text = blocks[0]!.text;
    let last = text.indexOf("# Mentoring in the spirit of Dr. Hass");
    expect(last).toBe(0);
    for (const name of REFERENCE_FILES) {
      const at = text.indexOf(`## Reference: ${name}`);
      expect(at, name).toBeGreaterThan(last);
      last = at;
    }
    expect(text.indexOf("# How you run inside the app")).toBeGreaterThan(last);
  });

  it("has a version made of the content date and a hash of the text", async () => {
    expect(await promptVersion()).toMatch(/^\d{4}-\d{2}-\d{2}\+[0-9a-f]{8}$/);
  });
});

describe("context block", () => {
  it("carries profile, last summary, commitments with due dates and the backlog", () => {
    const text = contextBlock({
      name: "سارة",
      language: "ar",
      register: "msa",
      spiritual: null,
      timezone: "Africa/Cairo",
      today: "Saturday 2026-12-12 09:00",
      kind: "weekly_review",
      lastSummary: {
        date: "2026-12-05",
        objective: "بداية ثابتة",
        insights: ["الصغير الثابت"],
        decisions: [],
        nextSteps: [{ text: "أذكار الصباح", when: "بعد الفجر" }],
        wisdom: "«كن ابن وقتك»",
        forNextTime: "ما الذي أعانك؟",
      },
      openCommitments: [{ text: "أذكار الصباح", due: "كل يوم" }],
      backlog: ["قيام الليل"],
      reviewAgenda: ["أذكار الصباح"],
    });
    expect(text).toContain("mentee_name: سارة");
    expect(text).toContain("spiritual_dimension: ask");
    expect(text).toContain("last_summary (2026-12-05):");
    expect(text).toContain("- أذكار الصباح (due: كل يوم)");
    expect(text).toContain("practice_backlog:\n- قيام الليل");
    expect(text).toContain("review_agenda:\n- أذكار الصباح");
  });
});

import { approvedSayingsBlock, libraryBlock, passageTexts, refsIn } from "@/server/mentor/prompt";

describe("library block", () => {
  const block = libraryBlock([
    {
      ref: "anwar:12",
      bookTitle: "أنوار الشريعة ومعارج الحقيقة",
      bookNote: null,
      chapter: 'الفصل "الأول"',
      page: "ص 30",
      text: "نص <b>المقطع</b>",
    },
  ]);
  it("carries book, chapter and page on each passage, with markup neutralised", () => {
    expect(block).toContain('<passage ref="anwar:12" book="أنوار الشريعة ومعارج الحقيقة" chapter="الفصل  الأول" page="ص 30">');
    expect(block).not.toContain("<b>");
  });
  it("round-trips refs and texts for de-duplication and the verbatim check", () => {
    expect(refsIn(block)).toEqual(["anwar:12"]);
    expect(passageTexts(block)).toEqual(["نص  b المقطع /b "]);
  });
  it("lists approved sayings with their source", () => {
    expect(approvedSayingsBlock([])).toBeNull();
    expect(approvedSayingsBlock([{ text: "كن ابن وقتك", sourceBook: "وصيتي", sourceDetail: "ص 3" }])).toContain(
      "- «كن ابن وقتك» — وصيتي، ص 3",
    );
  });
});
