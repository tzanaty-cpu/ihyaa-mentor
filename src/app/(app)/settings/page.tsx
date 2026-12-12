import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { PageHeader } from "@/components/page-header";
import { logoutAction } from "@/app/actions/auth";
import { DeleteAccountForm, SettingsForm } from "./settings-forms";

export const metadata: Metadata = { title: "الإعدادات" };

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <div className="space-y-6">
      <PageHeader title="الإعدادات" />
      <SettingsForm
        nickname={user.nickname ?? ""}
        weeklyReviewDay={user.weeklyReviewDay}
        reviewSampleOptIn={user.consents?.reviewSampleOptIn ?? false}
      />

      <section className="card space-y-3">
        <h2 className="font-semibold">بياناتك</h2>
        <p className="text-sm text-muted">نزّل نسخة من كل بياناتك (المحادثات، البطاقات، الالتزامات، التذكيرات، المراجعات).</p>
        <a href="/api/account/export" className="btn-secondary">
          تنزيل بياناتي
        </a>
      </section>

      <section className="card flex items-center justify-between">
        <div className="text-sm text-muted">
          <Link href="/about" className="text-accent">
            عن التطبيق
          </Link>{" "}
          ·{" "}
          <Link href="/privacy" className="text-accent">
            الخصوصية
          </Link>
        </div>
        <form action={logoutAction}>
          <button className="btn-secondary">خروج</button>
        </form>
      </section>

      <DeleteAccountForm />
    </div>
  );
}
