import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSayingsMd } from "@/lib/sayings-md";

describe("sayings.md import", () => {
  const items = parseSayingsMd(readFileSync("content/mentor/references/sayings.md", "utf8"));

  it("reads his sayings with their books", () => {
    expect(items.length).toBeGreaterThan(25);
    expect(items).toContainEqual(expect.objectContaining({ sourceBook: "وصيتي لإخوتي وبناتي وأسرتي", text: expect.stringContaining("كن ابن وقتك") }));
    for (const s of items) expect(s.sourceBook).toBeTruthy();
  });

  it("leaves out verses and words that are not his", () => {
    const all = items.map((s) => s.text).join("\n");
    expect(all).not.toContain("﴿");
    expect(all).not.toContain("اللهم اجعل الدنيا في أيدينا"); // a du'a he embodied, not his words
    expect(all).not.toContain("إنك لا يمكن أن تتواضع حقًا"); // Tamer's lesson
    expect(all).not.toContain("ما استحق أن يولد"); // his school's motto
  });
});
