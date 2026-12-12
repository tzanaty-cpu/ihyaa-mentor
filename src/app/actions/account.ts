"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { completeOnboarding, deleteAccount, setLanguage, updateSettings } from "@/server/services/account";
import { endSession } from "@/server/auth/session";

export type FormState = { ok: boolean; message?: string };

export async function completeOnboardingAction(input: {
  nickname: string;
  ageConfirmed: boolean;
  residesInEgypt: boolean;
  disclosuresAccepted: boolean;
  historyConsent: boolean;
  reviewSampleOptIn: boolean;
  language: "ar" | "en";
  register: "msa" | "egyptian";
  spiritualPref: "none" | "light" | "full" | null;
}): Promise<FormState> {
  const user = await requireUser({ allowNotOnboarded: true });
  try {
    await completeOnboarding(user.id, input);
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "راجع البيانات: الاسم المستعار من ٢ إلى ٣٠ حرفًا، ويلزم الموافقة على كل النقاط." };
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
      language: form.get("language"),
      register: form.get("register") ?? "msa",
      spiritualPref: form.get("spiritualPref") || null,
    });
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "الاسم المستعار من ٢ إلى ٣٠ حرفًا، حروفًا وأرقامًا فقط." };
    throw err;
  }
  revalidatePath("/settings");
  return { ok: true, message: "تم الحفظ." };
}

export async function deleteAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser({ allowNotOnboarded: true });
  if (String(form.get("confirm") ?? "").trim() !== "احذف") return { ok: false, message: "اكتب كلمة «احذف» للتأكيد." };
  await endSession();
  await deleteAccount(user.id);
  redirect("/?deleted=1");
}

/** The language toggle in the chat screen. The mentor is told on the next turn. */
export async function setLanguageAction(language: "ar" | "en"): Promise<void> {
  const user = await requireUser();
  if (language !== "ar" && language !== "en") return;
  await setLanguage(user.id, language);
  revalidatePath("/chat", "layout");
}
