"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { deleteConversation, openConversation, startConversation } from "@/server/mentor/engine";
import { decideProposal } from "@/server/mentor/proposals";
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

export async function weeklyReviewSessionAction(): Promise<void> {
  const user = await requireUser();
  redirect(`/chat/${await startConversation(user.id, "weekly_review")}`);
}

const decisionSchema = z.object({
  kind: z.enum(["commitment", "reminder", "review"]),
  ids: z.array(z.uuid()).min(1).max(12),
  accept: z.boolean(),
});

/** The mentee's answer to a confirm chip. The mentor hears about it on the next turn. */
export async function decideProposalAction(input: z.input<typeof decisionSchema>): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    await decideProposal(user.id, parsed.data.kind, parsed.data.ids, parsed.data.accept);
    revalidatePath("/home");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function deleteConversationAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = z.uuid().safeParse(formData.get("id"));
  if (id.success) await deleteConversation(user.id, id.data);
  revalidatePath("/chat");
  redirect("/chat");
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
