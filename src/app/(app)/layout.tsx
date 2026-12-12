import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/server/auth/session";
import { needsDisclosureRefresh } from "@/server/services/account";
import { env } from "@/server/env";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (needsDisclosureRefresh(user)) redirect("/onboarding");
  return (
    <AppShell appName={env().APP_NAME} isReviewer={user.role === "reviewer" || user.role === "admin"}>
      {children}
    </AppShell>
  );
}
