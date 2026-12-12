import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { listConversations } from "@/server/mentor/engine";
import { PageHeader } from "@/components/page-header";
import { newSessionAction, startSessionAction } from "@/app/actions/chat";

export const metadata: Metadata = { title: "الجلسات" };

const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeZone: "Africa/Cairo" });

export default async function ChatListPage() {
  const user = await requireUser();
  const list = await listConversations(user.id);
  const open = list.find((c) => c.status === "open");
  return (
    <div>
      <PageHeader
        title="الجلسات"
        action={
          <form action={open ? startSessionAction : newSessionAction}>
            <button className="btn-primary">{open ? "كمّل الجلسة" : "جلسة جديدة"}</button>
          </form>
        }
      />
      {list.length === 0 ? (
        <p className="text-muted">لسه مفيش جلسات. ابدأ أول جلسة وخد وقتك.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((c) => (
            <li key={c.id}>
              <Link href={`/chat/${c.id}`} className="card flex items-center justify-between py-4 hover:border-accent/40">
                <span>جلسة {fmt.format(c.createdAt)}</span>
                <span className={`rounded-full px-3 py-0.5 text-xs ${c.status === "open" ? "bg-accent-soft text-accent" : "bg-paper text-muted"}`}>
                  {c.status === "open" ? "مفتوحة" : "مختومة"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
