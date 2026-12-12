"use client";

import { useTransition } from "react";
import type { ReminderView } from "@/server/reminders/service";
import { deleteReminderAction, toggleReminderAction } from "@/app/actions/reminders";
import { DAY_NAMES } from "./reminder-form";

function daysLabel(days: number[]): string {
  if (days.length === 7) return "كل يوم";
  return days.map((d) => DAY_NAMES[d]).join("، ");
}

export function ReminderList({ items }: { items: ReminderView[] }) {
  const [pending, start] = useTransition();
  if (items.length === 0) return <p className="text-sm text-muted">لا توجد تذكيرات بعد.</p>;
  return (
    <ul className="space-y-2" aria-busy={pending}>
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
          <span dir="ltr" className="w-14 font-semibold tabular-nums text-accent">
            {r.timeOfDay}
          </span>
          <div className="flex-1">
            <p className={r.enabled ? "" : "text-muted line-through"}>{r.label}</p>
            <p className="text-xs text-muted">
              {daysLabel(r.daysOfWeek)} · {r.channel === "email" ? "بالبريد" : "إشعار"} ·{" "}
              <a href={`/api/reminders/${r.id}/ics`} className="text-accent underline" download>
                أضفه إلى تقويمي
              </a>
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={r.enabled}
              className="h-4 w-4 accent-accent"
              onChange={(e) => start(() => toggleReminderAction(r.id, e.target.checked))}
            />
            مفعّل
          </label>
          <button type="button" className="text-sm text-muted hover:text-danger" onClick={() => start(() => deleteReminderAction(r.id))}>
            حذف
          </button>
        </li>
      ))}
    </ul>
  );
}
