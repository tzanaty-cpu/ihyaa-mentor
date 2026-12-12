import { describe, expect, it } from "vitest";
import { localDate, nextOccurrence, zonedTimeToUtc } from "@/lib/time";

const CAIRO = "Africa/Cairo";

describe("time zones", () => {
  it("gives the Cairo local date", () => {
    // 23:30 UTC on Dec 12 is 01:30 on Dec 13 in Cairo (UTC+2 in winter).
    expect(localDate(new Date("2026-12-12T23:30:00Z"), CAIRO)).toBe("2026-12-13");
  });

  it("converts Cairo wall-clock time to UTC in winter and summer", () => {
    expect(zonedTimeToUtc(2026, 12, 12, 21, 0, CAIRO).toISOString()).toBe("2026-12-12T19:00:00.000Z");
    expect(zonedTimeToUtc(2026, 7, 1, 21, 0, CAIRO).toISOString()).toBe("2026-07-01T18:00:00.000Z");
  });
});

describe("nextOccurrence", () => {
  it("returns later today when the time has not passed", () => {
    const after = new Date("2026-12-12T10:00:00Z"); // 12:00 Cairo, Saturday
    expect(nextOccurrence(after, "21:00", [0, 1, 2, 3, 4, 5, 6], CAIRO).toISOString()).toBe("2026-12-12T19:00:00.000Z");
  });

  it("rolls to tomorrow when the time has passed", () => {
    const after = new Date("2026-12-12T19:00:00Z"); // exactly 21:00 Cairo
    expect(nextOccurrence(after, "21:00", [0, 1, 2, 3, 4, 5, 6], CAIRO).toISOString()).toBe("2026-12-13T19:00:00.000Z");
  });

  it("respects chosen weekdays (Friday only)", () => {
    const after = new Date("2026-12-12T10:00:00Z"); // Saturday
    expect(nextOccurrence(after, "05:30", [5], CAIRO).toISOString()).toBe("2026-12-18T03:30:00.000Z");
  });

  it("rejects bad input", () => {
    expect(() => nextOccurrence(new Date(), "25:00", [1], CAIRO)).toThrow();
    expect(() => nextOccurrence(new Date(), "08:00", [], CAIRO)).toThrow();
  });
});
