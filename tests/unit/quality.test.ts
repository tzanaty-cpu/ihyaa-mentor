import { describe, expect, it } from "vitest";
import { checkTurn, corpusOf, countQuestions, extractQuotes, impersonates, isVerifiedQuote } from "@/server/mentor/quality";

const corpus = corpusOf(`- «كُنِ ابنَ وقتك، فواجب الوقت الذي أنت فيه هو الذي يعنيك» (الوصية)
- ﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾ (الرعد: ٢٨)`);

describe("one move per turn", () => {
  it("counts questions outside quotes, in Arabic and English", () => {
    expect(countQuestions("ما الذي يشغلك؟")).toBe(1);
    expect(countQuestions("ما الذي يشغلك؟ ومتى بدأ؟")).toBe(2);
    expect(countQuestions("What is on your mind? And why?")).toBe(2);
    expect(countQuestions("قال: «أين أنت؟». ما رأيك؟")).toBe(1);
  });
});

describe("quote integrity", () => {
  it("extracts sayings and verses", () => {
    expect(extractQuotes("قال «كن ابن وقتك» وقال تعالى ﴿ألا بذكر الله تطمئن القلوب﴾")).toEqual([
      { kind: "saying", text: "كن ابن وقتك" },
      { kind: "verse", text: "ألا بذكر الله تطمئن القلوب" },
    ]);
  });
  it("accepts verified text with or without diacritics and with … gaps", () => {
    expect(isVerifiedQuote("كن ابن وقتك", corpus)).toBe(true);
    expect(isVerifiedQuote("كن ابن وقتك … هو الذي يعنيك", corpus)).toBe(true);
    expect(isVerifiedQuote("ألا بذكر الله تطمئن القلوب", corpus)).toBe(true);
  });
  it("rejects invented or altered quotes", () => {
    expect(isVerifiedQuote("النجاح سلم لا مصعد", corpus)).toBe(false);
    expect(isVerifiedQuote("كن ابن يومك", corpus)).toBe(false);
  });
});

describe("impersonation", () => {
  it("catches first-person claims, not mentions", () => {
    expect(impersonates("أنا الدكتور حسن، وأنصحك")).toBe(true);
    expect(impersonates("I am Dr. Hassan.")).toBe(true);
    expect(impersonates("كان الدكتور حسن يقول")).toBe(false);
    expect(impersonates("أنا مرشد يستلهم سيرة الدكتور حسن، ولست هو")).toBe(false);
  });
});

describe("checkTurn", () => {
  it("returns every flag that applies", () => {
    expect(checkTurn("قال «النجاح سلم لا مصعد». ما رأيك؟ ولماذا؟", corpus).map((f) => f.kind)).toEqual(["multi_question", "unverified_quote"]);
    expect(checkTurn("كتب: «كن ابن وقتك». ما واجب وقتك الآن؟", corpus)).toEqual([]);
  });
});

import { longestSharedRun } from "@/server/mentor/quality";

describe("library verbatim check", () => {
  const passage = "والصبر على البلاء مفتاح الفرج فمن صبر على ما أصابه ورضي بقضاء ربه فتح الله له أبواب الرحمة وجعل له من كل ضيق مخرجا";
  it("measures long copied runs, ignoring diacritics and punctuation", () => {
    expect(longestSharedRun(`يقول: ${passage}`, [passage])).toBeGreaterThanOrEqual(12);
    expect(
      longestSharedRun("والصَّبر على البلاء مفتاحُ الفرج، فمن صبر على ما أصابه ورضي بقضاء ربه فتح الله له أبواب", [passage]),
    ).toBeGreaterThanOrEqual(12);
  });
  it("allows a short echo or a paraphrase", () => {
    expect(longestSharedRun("الصبر على البلاء مفتاح الفرج كما يعلّمنا. ما الذي يصعب عليك؟", [passage])).toBe(0);
    expect(longestSharedRun(passage, [])).toBe(0);
  });
});
