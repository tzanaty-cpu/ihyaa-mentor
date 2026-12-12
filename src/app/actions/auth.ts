"use server";

import { redirect } from "next/navigation";
import { env } from "@/server/env";
import { requestLoginLink, verifyLoginToken } from "@/server/auth/login";
import { endSession, setSessionCookie } from "@/server/auth/session";
import { clientCountry, clientIpHash } from "@/server/http";
import { consoleOutbox } from "@/server/mail";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string; devLink?: string };

export async function requestLoginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const result = await requestLoginLink(email, { ipHash: await clientIpHash(), country: await clientCountry() });
  if (!result.ok) {
    const message = {
      invalid_email: "عنوان البريد الإلكتروني غير صحيح.",
      rate_limited: "طلبات كثيرة في وقت قصير. حاول بعد ساعة.",
      region: "النسخة الحالية متاحة لطلاب الدكتور حسن في مصر فقط.",
    }[result.reason];
    return { status: "error", message };
  }
  // Local development only (console mail is refused in production by env validation).
  const devLink = env().MAIL_TRANSPORT === "console" ? consoleOutbox.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] : undefined;
  return { status: "sent", devLink };
}

export async function verifyLoginAction(form: FormData): Promise<void> {
  const token = String(form.get("token") ?? "");
  const result = await verifyLoginToken(token);
  if (!result.ok) redirect("/auth/verify?error=expired");
  await setSessionCookie(result.sessionToken);
  redirect(result.user.onboardedAt ? "/home" : "/onboarding");
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/");
}
