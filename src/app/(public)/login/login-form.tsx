"use client";

import { useActionState } from "react";
import { requestLoginAction, type LoginState } from "@/app/actions/auth";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLoginAction, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="card mt-6 space-y-2" role="status">
        <h2 className="font-semibold">راجع إيميلك</h2>
        <p className="text-muted">لو الإيميل صحيح، هيوصلك رابط الدخول خلال دقيقة. الرابط صالح لمدة ٢٠ دقيقة ولمرة واحدة.</p>
        {state.devLink && (
          <a href={state.devLink} className="btn-secondary mt-2" data-testid="dev-login-link">
            (بيئة التطوير) افتح رابط الدخول
          </a>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-4">
      <div>
        <label htmlFor="email" className="label">
          الإيميل
        </label>
        <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" dir="ltr" className="input text-left" />
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? "جاري الإرسال…" : "ابعتلي رابط الدخول"}
      </button>
    </form>
  );
}
