"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { completeOnboarding, deleteAccount, updateSettings } from "@/server/services/account";
import { endSession } from "@/server/auth/session";

export type FormState = { ok: boolean; message?: string };

export async function completeOnboardingAction(input: {
  nickname: string;
  ageConfirmed: boolean;
  residesInEgypt: boolean;
  disclosuresAccepted: boolean;
  reviewSampleOptIn: boolean;
}): Promise<FormState> {
  const user = await requireUser({ allowNotOnboarded: true });
  try {
    await completeOnboarding(user.id, input);
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "راجع البيانات: الاسم المستعار من ٢ لـ ٣٠ حرف، ولازم توافق على كل النقاط." };
    throw err;
  }
  redirect("/home");
}

export async function updateSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const day = form.get("weeklyReviewDay");
  try {
    await updateSettings(user, {
      nickname: String(form.get("nickname") ?? ""),
      weeklyReviewDay: day === "" || day === null ? null : Number(day),
      reviewSampleOptIn: form.get("reviewSampleOptIn") === "on",
    });
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "الاسم المستعار من ٢ لـ ٣٠ حرف، حروف وأرقام بس." };
    throw err;
  }
  revalidatePath("/settings");
  return { ok: true, message: "اتحفظ." };
}

export async function deleteAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser({ allowNotOnboarded: true });
  if (String(form.get("confirm") ?? "").trim() !== "امسح") return { ok: false, message: "اكتب كلمة «امسح» للتأكيد." };
  await endSession();
  await deleteAccount(user.id);
  redirect("/?deleted=1");
}
