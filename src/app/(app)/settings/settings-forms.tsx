"use client";

import { useActionState } from "react";
import { deleteAccountAction, updateSettingsAction, type FormState } from "@/app/actions/account";
import { DAY_NAMES } from "../reminders/reminder-form";

export function SettingsForm(props: { nickname: string; weeklyReviewDay: number | null; reviewSampleOptIn: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateSettingsAction, { ok: false });
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="nickname" className="label">
          الاسم المستعار
        </label>
        <input id="nickname" name="nickname" defaultValue={props.nickname} maxLength={30} required className="input" />
      </div>
      <div>
        <label htmlFor="weeklyReviewDay" className="label">
          يوم المراجعة الأسبوعية
        </label>
        <select id="weeklyReviewDay" name="weeklyReviewDay" defaultValue={props.weeklyReviewDay ?? ""} className="input">
          <option value="">من غير</option>
          {DAY_NAMES.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="reviewSampleOptIn" defaultChecked={props.reviewSampleOptIn} className="mt-1.5 h-5 w-5 accent-accent" />
        <span className="text-[0.95rem]">موافق إن المراجع الديني يراجع عينات من محادثاتي من غير ما يعرف أنا مين.</span>
      </label>
      {state.message && (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-accent" : "text-danger"}`}>
          {state.message}
        </p>
      )}
      <button className="btn-primary" disabled={pending}>
        احفظ
      </button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccountAction, { ok: false });
  return (
    <form action={action} className="space-y-3 rounded-(--radius-card) border border-danger/30 bg-danger-soft p-5">
      <h2 className="font-semibold text-danger">امسح كل حاجة</h2>
      <p className="text-sm">
        هيتمسح حسابك وكل محادثاتك وبطاقاتك والتزاماتك وتذكيراتك ومراجعاتك نهائيًا. مفيش رجوع. اكتب «امسح» للتأكيد.
      </p>
      <input name="confirm" className="input" autoComplete="off" aria-label="اكتب امسح للتأكيد" />
      {state.message && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
      <button className="btn-danger" disabled={pending}>
        امسح حسابي نهائيًا
      </button>
    </form>
  );
}
