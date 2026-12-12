"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { openConversation, startConversation } from "@/server/mentor/engine";
import { createReport } from "@/server/services/reports";

/** Continues the open session if there is one; otherwise starts a new one. */
export async function startSessionAction(): Promise<void> {
  const user = await requireUser();
  const id = (await openConversation(user.id)) ?? (await startConversation(user.id));
  redirect(`/chat/${id}`);
}

export async function newSessionAction(): Promise<void> {
  const user = await requireUser();
  redirect(`/chat/${await startConversation(user.id)}`);
}

export async function reportAction(input: { messageId: string; reason: string; note?: string }): Promise<{ ok: boolean }> {
  const user = await requireUser();
  try {
    await createReport(user.id, input);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
