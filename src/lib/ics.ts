/**
 * A calendar file (.ics) for a weekly-repeating reminder, so the mentee can
 * add it to their own calendar. Times are local to their time zone.
 */
const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export type IcsReminder = {
  uid: string;
  title: string;
  timeOfDay: string; // HH:MM
  daysOfWeek: number[];
  timezone: string;
  firstDate: string; // YYYY-MM-DD, local
  url?: string;
};

/** RFC 5545 text escaping, then folding at 75 octets. */
function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function reminderIcs(r: IcsReminder, now = new Date()): string {
  const [h, m] = r.timeOfDay.split(":");
  const date = r.firstDate.replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const days = [...new Set(r.daysOfWeek)].sort().map((d) => BYDAY[d]);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ihya//Mentor//AR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${r.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${r.timezone}:${date}T${h}${m}00`,
    "DURATION:PT15M",
    `RRULE:FREQ=WEEKLY;BYDAY=${days.join(",")}`,
    `SUMMARY:${escapeText(r.title)}`,
    ...(r.url ? [`URL:${r.url}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(r.title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
