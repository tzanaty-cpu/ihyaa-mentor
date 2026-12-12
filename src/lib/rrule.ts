/**
 * The small RRULE subset the mentor may use for reminders, mapped onto the
 * app's schedule model (local "HH:MM" times on chosen weekdays).
 *
 *   FREQ=DAILY                       every day at the time of `start`
 *   FREQ=DAILY;BYHOUR=5,13,21        three times a day (BYMINUTE optional)
 *   FREQ=WEEKLY;BYDAY=TH             weekly on the given days, time from start or BYHOUR
 */
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

export type Schedule = { times: string[]; days: number[] };

const pad = (n: number) => String(n).padStart(2, "0");

export function parseLocalDateTime(s: string): { year: number; month: number; day: number; hour: number; minute: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  return { year, month, day, hour, minute };
}

/** Weekday (0 = Sunday) of a calendar date, independent of time zone. */
export function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function parseRrule(rrule: string, start: string): Schedule | { error: string } {
  const st = parseLocalDateTime(start);
  if (!st) return { error: "start must be local time YYYY-MM-DDTHH:MM" };
  const parts = new Map<string, string>();
  for (const piece of rrule.replace(/^RRULE:/i, "").split(";")) {
    const [k, v] = piece.split("=");
    if (k && v) parts.set(k.trim().toUpperCase(), v.trim().toUpperCase());
  }
  const freq = parts.get("FREQ");
  if (freq !== "DAILY" && freq !== "WEEKLY") return { error: "Only FREQ=DAILY or FREQ=WEEKLY are supported" };
  for (const k of parts.keys()) {
    if (!["FREQ", "BYDAY", "BYHOUR", "BYMINUTE", "INTERVAL"].includes(k)) return { error: `${k} is not supported` };
  }
  if ((parts.get("INTERVAL") ?? "1") !== "1") return { error: "INTERVAL other than 1 is not supported" };

  const hours = parts.has("BYHOUR") ? parts.get("BYHOUR")!.split(",").map(Number) : [st.hour];
  const minutes = parts.has("BYMINUTE") ? parts.get("BYMINUTE")!.split(",").map(Number) : [st.minute];
  if (hours.some((h) => !Number.isInteger(h) || h < 0 || h > 23) || minutes.some((m) => !Number.isInteger(m) || m < 0 || m > 59)) {
    return { error: "BYHOUR must be 0-23 and BYMINUTE 0-59" };
  }
  if (hours.length * minutes.length > 6) return { error: "At most 6 times a day" };
  const times = [...new Set(hours.flatMap((h) => minutes.map((m) => `${pad(h)}:${pad(m)}`)))].sort();

  let days: number[];
  if (freq === "DAILY") {
    if (parts.has("BYDAY")) return { error: "Use FREQ=WEEKLY with BYDAY" };
    days = [0, 1, 2, 3, 4, 5, 6];
  } else if (parts.has("BYDAY")) {
    const codes = parts.get("BYDAY")!.split(",");
    const idx = codes.map((c) => DAY_CODES.indexOf(c as (typeof DAY_CODES)[number]));
    if (idx.some((i) => i < 0)) return { error: "BYDAY values must be SU,MO,TU,WE,TH,FR,SA" };
    days = [...new Set(idx)].sort();
  } else {
    days = [weekdayOf(st.year, st.month, st.day)];
  }
  return { times, days };
}
