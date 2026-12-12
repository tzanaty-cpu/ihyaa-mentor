"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createSayingAction,
  proposeSayingAction,
  resolveReportAction,
  setSayingStatusAction,
  type ProposeState,
  type SayingFormState,
} from "@/app/actions/console";

export function SayingForm({ books }: { books: string[] }) {
  const [state, action, pending] = useActionState<SayingFormState, FormData>(createSayingAction, { ok: false });
  return (
    <form action={action} className="card space-y-3" key={state.ok ? state.message : "f"}>
      <h2 className="font-semibold">إضافة قول</h2>
      <p className="text-sm text-muted">انسخ النص حرفيًا من الكتاب. يُضاف القول مسودةً، ولا يظهر في التطبيق إلا بعد الاعتماد.</p>
      <textarea name="text" rows={3} required minLength={5} maxLength={1200} className="input font-reading" placeholder="نص القول" />
      <div className="grid gap-3 sm:grid-cols-2">
        <select name="sourceBook" required className="input" defaultValue="">
          <option value="" disabled>
            الكتاب
          </option>
          {books.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <input name="sourceDetail" className="input" placeholder="الصفحة أو الفصل" maxLength={120} />
      </div>
      <input name="tags" className="input" placeholder="كلمات مفتاحية مفصولة بفواصل: الصبر، النية، الذكر" />
      {state.message && <p className={`text-sm ${state.ok ? "text-accent" : "text-danger"}`}>{state.message}</p>}
      <button className="btn-primary" disabled={pending}>
        إضافة كمسودة
      </button>
    </form>
  );
}

export function SayingStatusButtons({ id, status }: { id: string; status: "draft" | "approved" | "retired" }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      {status !== "approved" && (
        <button className="btn-primary px-4 py-1.5 text-sm" disabled={pending} onClick={() => start(() => setSayingStatusAction(id, "approved"))}>
          اعتماد
        </button>
      )}
      {status === "approved" && (
        <button className="btn-secondary px-4 py-1.5 text-sm" disabled={pending} onClick={() => start(() => setSayingStatusAction(id, "retired"))}>
          إيقاف
        </button>
      )}
      {status === "retired" && (
        <button className="btn-ghost px-4 py-1.5 text-sm" disabled={pending} onClick={() => start(() => setSayingStatusAction(id, "draft"))}>
          إرجاع لمسودة
        </button>
      )}
    </div>
  );
}

export function ReportActions({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <input value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="ملاحظة المراجع (تُحفظ في السجل)" maxLength={1000} />
      <div className="flex gap-2">
        <button className="btn-primary px-4 py-1.5 text-sm" disabled={pending} onClick={() => start(() => resolveReportAction(id, "reviewed", note))}>
          تمت المراجعة
        </button>
        <button className="btn-secondary px-4 py-1.5 text-sm" disabled={pending} onClick={() => start(() => resolveReportAction(id, "dismissed", note))}>
          تجاهل
        </button>
      </div>
    </div>
  );
}

/** Turn a library passage into a draft saying: trim the text to the saying, fix OCR slips, add tags. */
export function ProposeSayingForm({ passageId, text }: { passageId: string; text: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ProposeState, FormData>(proposeSayingAction, { ok: false });
  if (state.ok) return <p className="text-sm text-accent">{state.message}</p>;
  if (!open) {
    return (
      <button type="button" className="btn-secondary px-4 py-1.5 text-sm" onClick={() => setOpen(true)}>
        اقترحه قولًا
      </button>
    );
  }
  return (
    <form action={action} className="space-y-2 border-t border-line pt-3">
      <input type="hidden" name="passageId" value={passageId} />
      <p className="text-sm text-muted">
        احذف ما ليس من القول، وصحّح أخطاء القراءة الآلية بالمقارنة مع الكتاب. يُضاف مسودةً بالكتاب والصفحة.
      </p>
      <textarea name="text" rows={4} required minLength={5} maxLength={1200} className="input font-reading" defaultValue={text} />
      <input name="tags" className="input" placeholder="كلمات مفتاحية مفصولة بفواصل" />
      {state.message && <p className="text-sm text-danger">{state.message}</p>}
      <div className="flex gap-2">
        <button className="btn-primary px-4 py-1.5 text-sm" disabled={pending}>
          إضافة كمسودة
        </button>
        <button type="button" className="btn-ghost px-4 py-1.5 text-sm" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </div>
    </form>
  );
}
