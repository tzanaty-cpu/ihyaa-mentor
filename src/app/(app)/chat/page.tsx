import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { listConversations } from "@/server/mentor/engine";
import { PageHeader } from "@/components/page-header";
import { deleteConversationAction, newSessionAction, startSessionAction } from "@/app/actions/chat";

export const metadata: Metadata = { title: "سجلّ الجلسات" };

const KIND = { intro: "جلسة تعارف", regular: "جلسة", weekly_review: "مراجعة أسبوعية" } as const;

/** The mentee's history: every session, kept for the life of the account, each one deletable. */
export default async function ChatListPage() {
  const user = await requireUser();
  const list = await listConversations(user.id);
  const open = list.find((c) => c.status === "open");
  const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short", timeZone: user.timezone });
  return (
    <div>
      <PageHeader
        title="سجلّ الجلسات"
        lead="جلساتك محفوظة في حسابك ليبني المرشد على ما سبق. حذف الجلسة نهائي، وتبقى الالتزامات التي أكدتها."
        action={
          <form action={open ? startSessionAction : newSessionAction}>
            <button className="btn-primary">{open ? "أكمل الجلسة" : "جلسة جديدة"}</button>
          </form>
        }
      />
      {list.length === 0 ? (
        <p className="text-muted">لا توجد جلسات بعد. ابدأ أول جلسة، وخذ وقتك.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <li key={c.id} className="card flex items-start justify-between gap-3 py-4">
              <Link href={`/chat/${c.id}`} className="min-w-0 flex-1 hover:text-accent">
                <p className="text-sm text-muted">
                  {KIND[c.kind]} · {fmt.format(c.createdAt)}
                  {c.status === "open" && <span className="ms-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">مفتوحة</span>}
                </p>
                <p className="mt-1 line-clamp-2">{c.objective ?? "لم تُلخَّص بعد"}</p>
              </Link>
              <form action={deleteConversationAction}>
                <input type="hidden" name="id" value={c.id} />
                <button className="text-sm text-muted hover:text-danger" aria-label={`احذف ${KIND[c.kind]} ${fmt.format(c.createdAt)}`}>
                  حذف
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
