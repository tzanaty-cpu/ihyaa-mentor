"use client";

import { useActionState } from "react";
import { deleteAccountAction, updateSettingsAction, type FormState } from "@/app/actions/account";
import { DAY_NAMES } from "../reminders/reminder-form";

type SettingsProps = {
  nickname: string;
  weeklyReviewDay: number | null;
  reviewSampleOptIn: boolean;
  language: "ar" | "en";
  register: "msa" | "egyptian" | "en";
  spiritualPref: "none" | "light" | "full" | null;
};

export function SettingsForm(props: SettingsProps) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateSettingsAction, { ok: false });
  return (
    <form action={action} className="card space-y-4">
      <div>
        <label htmlFor="nickname" className="label">
          الاسم المستعار
        </label>
        <input id="nickname" name="nickname" defaultValue={props.nickname} maxLength={30} required className="input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="language" className="label">
            لغة الجلسات
          </label>
          <select id="language" name="language" defaultValue={props.language} className="input">
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </div>
        <div>
          <label htmlFor="register" className="label">
            أسلوب المرشد بالعربية
          </label>
          <select id="register" name="register" defaultValue={props.register === "en" ? "msa" : props.register} className="input">
            <option value="msa">فصحى بسيطة</option>
            <option value="egyptian">عامية مصرية</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="spiritualPref" className="label">
          البعد الروحي في الجلسات
        </label>
        <select id="spiritualPref" name="spiritualPref" defaultValue={props.spiritualPref ?? ""} className="input">
          <option value="full">بحضور كامل</option>
          <option value="light">بقدر خفيف</option>
          <option value="none">بلا بُعد ديني</option>
          <option value="">يسألني المرشد</option>
        </select>
      </div>
      <div>
        <label htmlFor="weeklyReviewDay" className="label">
          يوم المراجعة الأسبوعية
        </label>
        <select id="weeklyReviewDay" name="weeklyReviewDay" defaultValue={props.weeklyReviewDay ?? ""} className="input">
          <option value="">بدون</option>
          {DAY_NAMES.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="reviewSampleOptIn" defaultChecked={props.reviewSampleOptIn} className="mt-1.5 h-5 w-5 accent-accent" />
        <span className="text-[0.95rem]">أوافق على أن يراجع المراجع الديني عينات من جلساتي دون أن يعرف هويتي.</span>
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
      <h2 className="font-semibold text-danger">حذف كل شيء</h2>
      <p className="text-sm">
        سيُحذف حسابك وكل جلساتك وخلاصاتها والتزاماتك وتذكيراتك ومراجعاتك نهائيًا، ولا يمكن التراجع. اكتب «احذف» للتأكيد.
      </p>
      <input name="confirm" className="input" autoComplete="off" aria-label="اكتب احذف للتأكيد" />
      {state.message && (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      )}
      <button className="btn-danger" disabled={pending}>
        احذف حسابي نهائيًا
      </button>
    </form>
  );
}
