"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { archiveCommitment, removeBacklogItem, setCommitmentDone } from "@/server/services/cards";

const id = z.uuid();

export async function toggleCommitmentAction(commitmentId: string, done: boolean): Promise<void> {
  const user = await requireUser();
  await setCommitmentDone(user.id, id.parse(commitmentId), done);
  revalidatePath("/home");
}

export async function archiveCommitmentAction(commitmentId: string): Promise<void> {
  const user = await requireUser();
  await archiveCommitment(user.id, id.parse(commitmentId));
  revalidatePath("/home");
}

export async function removeBacklogAction(itemId: string): Promise<void> {
  const user = await requireUser();
  await removeBacklogItem(user.id, id.parse(itemId));
  revalidatePath("/home");
}
