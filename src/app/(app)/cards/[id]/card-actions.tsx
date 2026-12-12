"use client";

import { useState, useTransition } from "react";
import { emailCardAction } from "@/app/actions/cards";

export function CardActions({ cardId }: { cardId: string }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button type="button" className="btn-secondary" onClick={() => window.print()}>
        احفظها PDF
      </button>
      <button
        type="button"
        className="btn-secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await emailCardAction(cardId);
            setMessage({ ok: res.ok, text: res.message });
          })
        }
      >
        {pending ? "لحظة…" : "أرسلها إلى بريدي"}
      </button>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-accent" : "text-danger"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
