import { describe, expect, it } from "vitest";
import { parseRrule } from "@/lib/rrule";

describe("parseRrule", () => {
  it("reads a daily rule at the start time", () => {
    expect(parseRrule("FREQ=DAILY", "2026-12-12T06:30")).toEqual({ times: ["06:30"], days: [0, 1, 2, 3, 4, 5, 6] });
  });
  it("reads several times a day", () => {
    expect(parseRrule("RRULE:FREQ=DAILY;BYHOUR=21,5,13;BYMINUTE=0", "2026-12-12T05:00")).toEqual({
      times: ["05:00", "13:00", "21:00"],
      days: [0, 1, 2, 3, 4, 5, 6],
    });
  });
  it("reads weekly days, and falls back to the start's weekday", () => {
    expect(parseRrule("FREQ=WEEKLY;BYDAY=TH,MO", "2026-12-12T20:00")).toEqual({ times: ["20:00"], days: [1, 4] });
    // 2026-12-12 is a Saturday.
    expect(parseRrule("FREQ=WEEKLY", "2026-12-12T20:00")).toEqual({ times: ["20:00"], days: [6] });
  });
  it("refuses what the app cannot schedule", () => {
    for (const [rule, start] of [
      ["FREQ=MONTHLY", "2026-12-12T06:30"],
      ["FREQ=DAILY;INTERVAL=2", "2026-12-12T06:30"],
      ["FREQ=DAILY;COUNT=3", "2026-12-12T06:30"],
      ["FREQ=DAILY;BYDAY=MO", "2026-12-12T06:30"],
      ["FREQ=WEEKLY;BYDAY=XX", "2026-12-12T06:30"],
      ["FREQ=DAILY;BYHOUR=25", "2026-12-12T06:30"],
      ["FREQ=DAILY;BYHOUR=1,2,3,4,5,6,7", "2026-12-12T06:30"],
      ["FREQ=DAILY", "after fajr"],
    ] as const) {
      expect(parseRrule(rule, start), rule).toHaveProperty("error");
    }
  });
});
