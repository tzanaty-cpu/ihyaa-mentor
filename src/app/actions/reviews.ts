"use server";

import { revalidatePath } from "next/cache";
import { localDate } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { questionsFor, saveReview, type ReviewKind } from "@/server/services/reviews";

export async function saveReviewAction(kind: ReviewKind, _prev: { ok: boolean }, form: FormData): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const answers: Record<string, string> = {};
  for (const q of questionsFor(kind)) answers[q.id] = String(form.get(q.id) ?? "");
  await saveReview(user.id, kind, localDate(new Date(), user.timezone), answers);
  revalidatePath("/home");
  return { ok: true };
}
