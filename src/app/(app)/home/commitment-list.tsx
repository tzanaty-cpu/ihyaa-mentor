"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { archiveCommitmentAction, toggleCommitmentAction } from "@/app/actions/commitments";
import { BellIcon } from "@/components/icons";

type Item = { id: string; text: string; done: boolean };

export function CommitmentList({ items }: { items: Item[] }) {
  const [optimistic, update] = useOptimistic(items, (state, change: { id: string; done?: boolean; remove?: boolean }) =>
    change.remove ? state.filter((i) => i.id !== change.id) : state.map((i) => (i.id === change.id ? { ...i, done: Boolean(change.done) } : i)),
  );
  const [, start] = useTransition();

  return (
    <ul className="space-y-2">
      {optimistic.map((c) => (
        <li key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
          <input
            type="checkbox"
            aria-label={`تم: ${c.text}`}
            className="h-5 w-5 shrink-0 accent-accent"
            checked={c.done}
            onChange={(e) => {
              const done = e.target.checked;
              start(async () => {
                update({ id: c.id, done });
                await toggleCommitmentAction(c.id, done);
              });
            }}
          />
          <span className={`flex-1 ${c.done ? "text-muted line-through" : ""}`}>{c.text}</span>
          <Link href={`/reminders?commitment=${c.id}`} aria-label="أضف تذكيرًا" className="text-muted hover:text-accent">
            <BellIcon className="h-5 w-5" />
          </Link>
          <button
            type="button"
            className="text-sm text-muted hover:text-danger"
            onClick={() =>
              start(async () => {
                update({ id: c.id, remove: true });
                await archiveCommitmentAction(c.id);
              })
            }
          >
            إخفاء
          </button>
        </li>
      ))}
    </ul>
  );
}
