"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { createReminder, deleteReminder, ReminderLimitError, setReminderEnabled } from "@/server/reminders/service";

export type ReminderFormState = { ok: boolean; message?: string };

export async function createReminderAction(_prev: ReminderFormState, form: FormData): Promise<ReminderFormState> {
  const user = await requireUser();
  try {
    await createReminder(user.id, user.timezone, {
      kind: String(form.get("kind") ?? "commitment"),
      label: String(form.get("label") ?? ""),
      timeOfDay: String(form.get("timeOfDay") ?? ""),
      daysOfWeek: form.getAll("days").map(Number),
      commitmentId: form.get("commitmentId") ? String(form.get("commitmentId")) : undefined,
      channel: form.get("channel") === "email" ? "email" : "push",
    });
  } catch (err) {
    if (err instanceof ReminderLimitError) return { ok: false, message: "بلغتَ الحد الأقصى (٢٠ تذكيرًا). احذف تذكيرًا قديمًا أولًا." };
    if (err instanceof z.ZodError) return { ok: false, message: "اكتب نص التذكير، واختر الوقت ويومًا واحدًا على الأقل." };
    throw err;
  }
  revalidatePath("/reminders");
  return { ok: true, message: "أُضيف التذكير." };
}

export async function toggleReminderAction(id: string, enabled: boolean): Promise<void> {
  const user = await requireUser();
  await setReminderEnabled(user.id, z.uuid().parse(id), enabled);
  revalidatePath("/reminders");
}

export async function deleteReminderAction(id: string): Promise<void> {
  const user = await requireUser();
  await deleteReminder(user.id, z.uuid().parse(id));
  revalidatePath("/reminders");
}
