import type { Metadata } from "next";
import Link from "next/link";
import { verifyLoginAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: "تأكيد الدخول" };

/**
 * The emailed link lands here; signing in needs a deliberate tap (a POST),
 * so mail scanners that prefetch links cannot use up the one-time token.
 */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (error || !token) {
    return (
      <div className="mx-auto max-w-md pt-8">
        <h1 className="text-2xl font-semibold">الرابط غير صالح</h1>
        <p className="mt-1 text-muted">ربما انتهت صلاحيته أو استُخدم من قبل. اطلب رابطًا جديدًا.</p>
        <Link href="/login" className="btn-primary mt-6">
          اطلب رابطًا جديدًا
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md pt-8">
      <h1 className="text-2xl font-semibold">مرحبًا بك</h1>
      <p className="mt-1 text-muted">اضغط للدخول.</p>
      <form action={verifyLoginAction} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn-primary w-full">
          دخول
        </button>
      </form>
    </div>
  );
}
