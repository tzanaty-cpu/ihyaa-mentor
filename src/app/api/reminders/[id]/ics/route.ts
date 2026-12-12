import { cookies } from "next/headers";
import { reminderIcs } from "@/lib/ics";
import { localDate } from "@/lib/time";
import { SESSION_COOKIE } from "@/server/auth/constants";
import { userForSessionToken } from "@/server/auth/session";
import { isUuid } from "@/server/content/sayings";
import { env } from "@/server/env";
import { getReminder } from "@/server/reminders/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Downloads one of the signed-in person's reminders as a calendar file. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await userForSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const r = await getReminder(user.id, id);
  if (!r) return Response.json({ error: "not_found" }, { status: 404 });
  const body = reminderIcs({
    uid: `${r.id}@ihya`,
    title: r.label,
    timeOfDay: r.timeOfDay,
    daysOfWeek: r.daysOfWeek,
    timezone: r.timezone,
    firstDate: localDate(new Date(r.nextRunAt), r.timezone),
    url: `${env().APP_URL}/home`,
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="reminder.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
