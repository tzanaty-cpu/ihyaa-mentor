"use server";

import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { sendMail } from "@/server/mail";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { cardMail, getCard } from "@/server/services/cards";
import { localDate } from "@/lib/time";

/** Sends a closing summary to the signed-in person's own address, and nowhere else. */
export async function emailCardAction(cardId: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const id = z.uuid().safeParse(cardId);
  if (!id.success) return { ok: false, message: "الخلاصة غير موجودة." };
  if (!(await consumeRateLimit(`card-mail:${user.id}`, 5, 3600))) return { ok: false, message: "أُرسلت رسائل كثيرة. حاول بعد ساعة." };
  const card = await getCard(user.id, id.data);
  if (!card) return { ok: false, message: "الخلاصة غير موجودة." };
  const e = env();
  await sendMail({ to: user.email, ...cardMail(card.card, localDate(card.createdAt, user.timezone), e.APP_NAME, `${e.APP_URL}/cards/${card.id}`) });
  return { ok: true, message: "أُرسلت إلى بريدك." };
}
