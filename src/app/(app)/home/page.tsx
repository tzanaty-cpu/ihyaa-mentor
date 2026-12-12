import type { Metadata } from "next";
import Link from "next/link";
import { localDate, zonedParts } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { sayingOfTheDay } from "@/server/content/sayings";
import { openConversation } from "@/server/mentor/engine";
import { listBacklog, listCards, listOpenCommitments } from "@/server/services/cards";
import { getReview } from "@/server/services/reviews";
import { SayingCard } from "@/components/content-cards";
import { MoonIcon } from "@/components/icons";
import { newSessionAction, startSessionAction, weeklyReviewSessionAction } from "@/app/actions/chat";
import { removeBacklogAction } from "@/app/actions/commitments";
import { CommitmentList } from "./commitment-list";

export const metadata: Metadata = { title: "الرئيسية" };

function greeting(hour: number): string {
  if (hour < 5) return "ليلة طيبة";
  if (hour < 12) return "صباح الخير";
  if (hour < 17) return "طاب يومك";
  return "مساء الخير";
}

export default async function HomePage() {
  const user = await requireUser();
  const now = new Date();
  const today = localDate(now, user.timezone);
  const parts = zonedParts(now, user.timezone);
  const [saying, openId, cards, commitments, evening, weekly, backlog] = await Promise.all([
    sayingOfTheDay(today),
    openConversation(user.id),
    listCards(user.id, 1),
    listOpenCommitments(user.id, user.timezone, now),
    getReview(user.id, "evening", today),
    getReview(user.id, "weekly", today),
    listBacklog(user.id),
  ]);
  const lastCard = cards[0];
  const isWeeklyDay = user.weeklyReviewDay === parts.weekday;
  // After the closing summary the session stays open (the mentee may still correct it), so offer both.
  const openSummarised = Boolean(openId && lastCard?.conversationId === openId);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">
        {greeting(parts.hour)}، {user.nickname}
      </h1>

      {saying && <SayingCard saying={saying} label="حكمة اليوم" />}

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">{openId && !openSummarised ? "جلستك مفتوحة" : "جلسة جديدة"}</h2>
        {lastCard && (!openId || openSummarised) && lastCard.card.forNextTime && (
          <p className="text-[0.95rem] text-muted">
            للجلسة القادمة: <span className="text-ink">{lastCard.card.forNextTime}</span>
          </p>
        )}
        {openSummarised ? (
          <div className="flex gap-2">
            <form action={newSessionAction} className="flex-1">
              <button className="btn-primary w-full">ابدأ جلسة جديدة</button>
            </form>
            <Link href={`/chat/${openId}`} className="btn-secondary">
              الجلسة الأخيرة
            </Link>
          </div>
        ) : (
          <form action={startSessionAction}>
            <button className="btn-primary w-full">{openId ? "أكمل الجلسة" : "ابدأ جلسة"}</button>
          </form>
        )}
      </section>

      {parts.hour >= 17 || parts.hour < 3 ? (
        <Link href="/review/evening" className="card flex items-center gap-4 hover:border-accent/40">
          <MoonIcon className="h-8 w-8 shrink-0 text-gold" />
          <div>
            <h2 className="font-semibold">محاسبة النفس</h2>
            <p className="text-sm text-muted">{evening ? "راجعتَ يومك اليوم. يمكنك التعديل." : "دقيقتان تراجع فيهما يومك قبل النوم."}</p>
          </div>
        </Link>
      ) : null}

      {isWeeklyDay && (
        <section className="card space-y-3">
          <h2 className="font-semibold">المراجعة الأسبوعية</h2>
          <p className="text-sm text-muted">{weekly ? "حفظتَ مراجعة هذا الأسبوع." : "اليوم موعد مراجعتك الأسبوعية: ماذا نجح، وماذا تعثّر، وما الخطوة التالية."}</p>
          <div className="flex flex-wrap gap-2">
            <form action={weeklyReviewSessionAction}>
              <button className="btn-primary">راجع أسبوعك مع المرشد</button>
            </form>
            <Link href="/review/weekly" className="btn-secondary">
              نموذج قصير
            </Link>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">التزاماتك</h2>
          <Link href="/reminders" className="text-sm text-accent">
            التذكيرات
          </Link>
        </div>
        {commitments.length === 0 ? (
          <p className="text-sm text-muted">لا توجد التزامات بعد. يظهر هنا ما تؤكده في الجلسات.</p>
        ) : (
          <CommitmentList items={commitments.map((c) => ({ id: c.id, text: c.due ? `${c.text} · ${c.due}` : c.text, done: c.done }))} />
        )}
      </section>

      {backlog.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">ممارسات مؤجّلة</h2>
          <p className="text-sm text-muted">اخترتَ أن تبدأ بها لاحقًا. يعود إليها المرشد حين تستقر الممارسة الحالية.</p>
          <ul className="card divide-y divide-line p-0">
            {backlog.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <span>{b.text}</span>
                <form action={removeBacklogAction.bind(null, b.id)}>
                  <button className="text-sm text-muted hover:text-danger">إزالة</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
