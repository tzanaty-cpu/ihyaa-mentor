import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_COOKIE } from "@/server/auth/constants";
import { userForSessionToken } from "@/server/auth/session";
import { removeSubscription, saveSubscription, subscriptionSchema } from "@/server/reminders/push";

export const runtime = "nodejs";

async function authed() {
  return userForSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function POST(request: Request) {
  const user = await authed();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  await saveSubscription(user.id, parsed.data);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await authed();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });
  await removeSubscription(user.id, parsed.data.endpoint);
  return Response.json({ ok: true });
}
