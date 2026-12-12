"use client";

import { useState, useTransition } from "react";
import type { ProposalView } from "@/lib/mentor-view";
import { decideProposalAction } from "@/app/actions/chat";

const KIND_LABEL: Record<ProposalView["kind"], string> = {
  commitment: "التزام مقترح",
  reminder: "تذكير مقترح",
  review: "مراجعة أسبوعية مقترحة",
};

/** Nothing the mentor proposes is saved as active until the mentee confirms it here. */
export function ProposalChip({ proposal, onDecided }: { proposal: ProposalView; onDecided?: () => void }) {
  const [state, setState] = useState(proposal.state);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  function decide(accept: boolean) {
    setFailed(false);
    start(async () => {
      const res = await decideProposalAction({ kind: proposal.kind, ids: proposal.ids, accept });
      if (res.ok) {
        setState(accept ? "active" : "declined");
        onDecided?.();
      } else setFailed(true);
    });
  }

  return (
    <div
      className={`rounded-2xl border px-4 py-3 ${state === "active" ? "border-accent/40 bg-accent-soft" : state === "declined" ? "border-line bg-paper opacity-75" : "border-gold/40 bg-gold-soft"}`}
      data-testid="proposal"
    >
      <p className="eyebrow mb-1">{KIND_LABEL[proposal.kind]}</p>
      <p className="font-medium">{proposal.title}</p>
      {proposal.detail && <p className="mt-0.5 text-sm text-muted">{proposal.detail}</p>}
      {state === "proposed" ? (
        <div className="mt-3 flex gap-2">
          <button className="btn-primary px-4 py-1.5 text-sm" disabled={pending} onClick={() => decide(true)}>
            تأكيد
          </button>
          <button className="btn-secondary px-4 py-1.5 text-sm" disabled={pending} onClick={() => decide(false)}>
            لا، شكرًا
          </button>
        </div>
      ) : (
        <p role="status" className="mt-2 text-sm text-muted">
          {state === "active" ? "تم التأكيد." : "لم يُعتمد."}
        </p>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-sm text-danger">
          تعذّر الحفظ. حاول مرة أخرى.
        </p>
      )}
    </div>
  );
}
