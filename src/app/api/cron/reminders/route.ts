import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { sendDueReminders } from "@/server/reminders/service";
import { pruneRateLimits } from "@/server/security/rate-limit";
import { safeEqual } from "@/server/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called every minute by the scheduler (Supabase pg_cron in production, see
 * deploy/supabase-reminders-cron.sql; any external cron works)
 * with "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(request: Request) {
  const secret = env().CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return Response.json({ error: "unauthorized" }, { status: 401 });

  const started = Date.now();
  const result = await sendDueReminders();
  if (new Date().getUTCMinutes() === 0) await pruneRateLimits(new Date(Date.now() - 2 * 86_400_000));
  logger.info({ event: "cron.reminders", ...result, ms: Date.now() - started }, "reminders processed");
  return Response.json(result);
}
