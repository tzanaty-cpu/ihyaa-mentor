"use client";

import { useState, useTransition } from "react";
import { reportAction } from "@/app/actions/chat";
import { FlagIcon } from "@/components/icons";

const REASONS = [
  ["wrong_quote", "قول أو آية غير صحيحة"],
  ["religious_error", "خطأ ديني"],
  ["harmful", "كلام مؤذٍ أو خطِر"],
  ["tone", "الأسلوب غير مناسب"],
  ["other", "أمر آخر"],
] as const;

export function ReportButton({ messageId }: { messageId: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [reason, setReason] = useState<string>("religious_error");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (done) return <p className="text-xs text-muted">شكرًا، وصل البلاغ إلى المراجع.</p>;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-1 text-xs text-muted hover:text-danger">
        <FlagIcon className="h-3.5 w-3.5" /> بلّغ عن الرد
      </button>
    );
  }

  return (
    <form
      className="card space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await reportAction({ messageId, reason, note: note.trim() || undefined });
          if (res.ok) setDone(true);
        });
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">ما المشكلة؟</legend>
        <div className="space-y-1.5">
          {REASONS.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="accent-accent" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} placeholder="ملاحظة (اختياري)" className="input" />
      <p className="text-xs text-muted">يرى المراجع هذا الرد وملاحظتك فقط، دون اسمك.</p>
      <div className="flex gap-2">
        <button type="submit" className="btn-primary px-4 py-1.5" disabled={pending}>
          إرسال البلاغ
        </button>
        <button type="button" className="btn-ghost px-4 py-1.5" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
