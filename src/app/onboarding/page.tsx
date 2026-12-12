import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { disclosures } from "@content/disclosures";
import { requireUser } from "@/server/auth/session";
import { needsDisclosureRefresh } from "@/server/services/account";
import { env } from "@/server/env";
import { OnboardingFlow } from "./onboarding-flow";

export const metadata: Metadata = { title: "البداية" };

export default async function OnboardingPage() {
  const user = await requireUser({ allowNotOnboarded: true });
  if (user.onboardedAt && !needsDisclosureRefresh(user)) redirect("/home");
  return (
    <div className="mx-auto min-h-dvh max-w-lg px-5 py-8">
      <OnboardingFlow
        appName={env().APP_NAME}
        disclosures={[...disclosures]}
        defaults={{
          nickname: user.nickname ?? "",
          language: user.language,
          register: user.register === "en" ? "msa" : user.register,
          spiritualPref: user.spiritualPref,
          reviewSampleOptIn: user.consents?.reviewSampleOptIn ?? false,
        }}
        returning={Boolean(user.onboardedAt)}
      />
    </div>
  );
}
