/**
 * Time-zone aware helpers built on Intl only (no dependency), so reminders
 * fire at the person's local wall-clock time across DST changes.
 */

export const DEFAULT_TIMEZONE = "Africa/Cairo";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

export function zonedParts(instant: Date, timeZone: string): Parts {
  const map: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(instant)) map[p.type] = p.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    weekday: WEEKDAYS[map.weekday ?? "Sun"] ?? 0,
  };
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "YYYY-MM-DD" for the instant in the given zone. */
export function localDate(instant: Date, timeZone: string): string {
  const p = zonedParts(instant, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (Cairo is +120 or +180). */
function offsetMinutes(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(instant.getTime() / 60_000) * 60_000) / 60_000);
}

/**
 * The UTC instant of a local wall-clock time. For a time skipped by a DST
 * jump it returns the moment just after the jump; for a repeated time, the
 * first occurrence.
 */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let result = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  const second = guess - offsetMinutes(new Date(result), timeZone) * 60_000;
  if (second !== result) result = Math.min(result, second);
  return new Date(result);
}

export const TIME_OF_DAY_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Next instant strictly after `after` when a reminder at local `timeOfDay`
 * on `daysOfWeek` (0 = Sunday) in `timeZone` should fire.
 */
export function nextOccurrence(after: Date, timeOfDay: string, daysOfWeek: number[], timeZone: string): Date {
  const m = TIME_OF_DAY_RE.exec(timeOfDay);
  if (!m) throw new Error(`Invalid time of day "${timeOfDay}"`);
  const days = new Set(daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (days.size === 0) throw new Error("At least one day of the week is required");
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const start = zonedParts(after, timeZone);
  // Walk local calendar days forward; 8 covers "same weekday next week".
  for (let i = 0; i <= 8; i++) {
    const cal = new Date(Date.UTC(start.year, start.month - 1, start.day + i));
    const weekday = cal.getUTCDay();
    if (!days.has(weekday)) continue;
    const candidate = zonedTimeToUtc(cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate(), hour, minute, timeZone);
    if (candidate.getTime() > after.getTime()) return candidate;
  }
  throw new Error("No occurrence found"); // unreachable with a non-empty day set
}

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
