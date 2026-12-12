import { describe, expect, it } from "vitest";
import { reminderIcs } from "@/lib/ics";
import { normalizeCard } from "@/lib/mentor-view";

describe("reminder calendar file", () => {
  it("is a weekly repeating event in the mentee's time zone", () => {
    const ics = reminderIcs(
      { uid: "r1@ihya", title: "أذكار الصباح، بعد الفجر", timeOfDay: "06:30", daysOfWeek: [4, 0, 4], timezone: "Africa/Cairo", firstDate: "2026-12-13" },
      new Date("2026-12-12T10:00:00Z"),
    );
    expect(ics).toContain("DTSTART;TZID=Africa/Cairo:20261213T063000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=SU,TH");
    expect(ics.replace(/\r\n /g, "")).toContain("SUMMARY:أذكار الصباح، بعد الفجر");
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});

describe("stored cards", () => {
  it("reads the shape used before the mentor skill", () => {
    expect(
      normalizeCard({ cameWith: "ثقل", becameClear: "الصغير الثابت", decisions: ["x"], nextSteps: [], saying: { text: "كن ابن وقتك" }, bringNextTime: "ماذا أعانك" }),
    ).toEqual({ objective: "ثقل", insights: ["الصغير الثابت"], decisions: ["x"], nextSteps: [], wisdom: "«كن ابن وقتك»", forNextTime: "ماذا أعانك" });
  });
});
