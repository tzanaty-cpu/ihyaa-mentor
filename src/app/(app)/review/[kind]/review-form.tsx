"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ReviewQuestion } from "@content/evening-review";
import { saveReviewAction } from "@/app/actions/reviews";

type Props = { kind: "evening" | "weekly"; questions: ReviewQuestion[]; existing: Record<string, string> | null };

export function ReviewForm({ kind, questions, existing }: Props) {
  const [state, action, pending] = useActionState(saveReviewAction.bind(null, kind), { ok: false });

  if (state.ok) {
    return (
      <div className="card space-y-3 text-center" role="status">
        <p className="font-reading text-lg">تقبّل الله منك. اتحفظت مراجعتك.</p>
        <Link href="/home" className="btn-primary">
          الرئيسية
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      {questions.map((q) => (
        <div key={q.id} className="card">
          <label htmlFor={q.id} className="label text-base">
            {q.prompt}
          </label>
          {q.hint && <p className="mb-2 text-sm text-muted">{q.hint}</p>}
          <textarea id={q.id} name={q.id} rows={2} maxLength={1000} defaultValue={existing?.[q.id] ?? ""} className="input" />
        </div>
      ))}
      <button className="btn-primary w-full" disabled={pending}>
        احفظ
      </button>
    </form>
  );
}
