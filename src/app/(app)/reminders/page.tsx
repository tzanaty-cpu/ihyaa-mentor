import type { Metadata } from "next";
import { requireUser } from "@/server/auth/session";
import { isUuid } from "@/server/content/sayings";
import { env, pushEnabled } from "@/server/env";
import { listReminders } from "@/server/reminders/service";
import { getCommitmentText } from "@/server/services/cards";
import { PageHeader } from "@/components/page-header";
import { PushToggle } from "./push-toggle";
import { ReminderForm } from "./reminder-form";
import { ReminderList } from "./reminder-list";

export const metadata: Metadata = { title: "التذكيرات" };

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ commitment?: string }> }) {
  const user = await requireUser();
  const { commitment } = await searchParams;
  const commitmentText = commitment && isUuid(commitment) ? await getCommitmentText(user.id, commitment) : null;
  const reminders = await listReminders(user.id);
  return (
    <div className="space-y-6">
      <PageHeader title="التذكيرات" lead="التذكير هو اللي بيحوّل الكلام لممارسة. اختار وقت يناسب يومك." />
      <PushToggle vapidPublicKey={pushEnabled() ? env().VAPID_PUBLIC_KEY! : null} />
      <ReminderForm commitmentId={commitmentText ? commitment! : undefined} defaultLabel={commitmentText ?? ""} />
      <ReminderList items={reminders} />
    </div>
  );
}
