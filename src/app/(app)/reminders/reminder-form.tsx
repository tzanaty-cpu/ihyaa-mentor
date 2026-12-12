"use client";

import { useActionState } from "react";
import { createReminderAction, type ReminderFormState } from "@/app/actions/reminders";

export const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const PRESETS = [
  { label: "أذكار الصباح", time: "06:30" },
  { label: "قيام الليل", time: "03:30" },
  { label: "أذكار المساء", time: "17:30" },
  { label: "محاسبة النفس", time: "21:30", kind: "evening_review" },
  { label: "الهاتف بعيدًا قبل النوم", time: "22:30" },
];

export function ReminderForm({ commitmentId, defaultLabel }: { commitmentId?: string; defaultLabel: string }) {
  const [state, action, pending] = useActionState<ReminderFormState, FormData>(createReminderAction, { ok: false });

  return (
    <form action={action} className="card space-y-4" key={state.ok ? state.message : "form"}>
      <h2 className="font-semibold">تذكير جديد</h2>
      {commitmentId && <input type="hidden" name="commitmentId" value={commitmentId} />}
      <div>
        <label htmlFor="label" className="label">
          ذكّرني بـ
        </label>
        <input id="label" name="label" className="input" defaultValue={defaultLabel} maxLength={200} required list="reminder-presets" />
        <datalist id="reminder-presets">
          {PRESETS.map((p) => (
            <option key={p.label} value={p.label} />
          ))}
        </datalist>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="timeOfDay" className="label">
            الوقت
          </label>
          <input id="timeOfDay" name="timeOfDay" type="time" className="input" defaultValue="21:30" required dir="ltr" />
        </div>
        <div>
          <label htmlFor="kind" className="label">
            النوع
          </label>
          <select id="kind" name="kind" className="input" defaultValue={commitmentId ? "commitment" : "commitment"}>
            <option value="commitment">التزام</option>
            <option value="evening_review">محاسبة النفس</option>
            <option value="weekly_review">المراجعة الأسبوعية</option>
            <option value="saying">حكمة اليوم</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="channel" className="label">
          طريقة التذكير
        </label>
        <select id="channel" name="channel" className="input" defaultValue="push">
          <option value="push">إشعار على الهاتف</option>
          <option value="email">رسالة بريد إلكتروني</option>
        </select>
      </div>
      <fieldset>
        <legend className="label">الأيام</legend>
        <div className="flex flex-wrap gap-2">
          {DAY_NAMES.map((d, i) => (
            <label key={d} className="cursor-pointer">
              <input type="checkbox" name="days" value={i} defaultChecked className="peer sr-only" />
              <span className="inline-block rounded-full border border-line px-3 py-1 text-sm peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                {d}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {state.message && (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-accent" : "text-danger"}`}>
          {state.message}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        أضف التذكير
      </button>
    </form>
  );
}
