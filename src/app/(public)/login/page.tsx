import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "الدخول" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md pt-8">
      <h1 className="text-2xl font-semibold">الدخول</h1>
      <p className="mt-1 text-muted">اكتب بريدك الإلكتروني وسنرسل لك رابط دخول، دون كلمة مرور.</p>
      <LoginForm />
    </div>
  );
}
