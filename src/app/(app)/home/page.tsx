import type { Metadata } from "next";
import Link from "next/link";
import { localDate, zonedParts } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { sayingOfTheDay } from "@/server/content/sayings";
import { openConversation } from "@/server/mentor/engine";
import { listCards, listOpenCommitments } from "@/server/services/cards";
import { getReview } from "@/server/services/reviews";
import { SayingCard } from "@/components/content-cards";
import { MoonIcon } from "@/components/icons";
import { startSessionAction } from "@/app/actions/chat";
import { CommitmentList } from "./commitment-list";

export const metadata: Metadata = { title: "الرئيسية" };

function greeting(hour: number): string {
  if (hour < 5) return "ليلة طيبة";
  if (hour < 12) return "صباح الخير";
  if (hour < 17) return "نهارك سعيد";
  return "مساء الخير";
}

export default async function HomePage() {
  const user = await requireUser();
  const now = new Date();
  const today = localDate(now, user.timezone);
  const parts = zonedParts(now, user.timezone);
  const [saying, openId, cards, commitments, evening, weekly] = await Promise.all([
    sayingOfTheDay(today),
    openConversation(user.id),
    listCards(user.id, 1),
    listOpenCommitments(user.id, user.timezone, now),
    getReview(user.id, "evening", today),
    getReview(user.id, "weekly", today),
  ]);
  const lastCard = cards[0];
  const isWeeklyDay = user.weeklyReviewDay === parts.weekday;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">
        {greeting(parts.hour)}، {user.nickname}
      </h1>

      {saying && <SayingCard saying={saying} label="حكمة اليوم" />}

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold">{openId ? "جلستك مفتوحة" : "جلسة جديدة"}</h2>
        {lastCard && !openId && (
          <p className="text-[0.95rem] text-muted">
            من آخر جلسة: <span className="text-ink">{lastCard.card.bringNextTime}</span>
          </p>
        )}
        <form action={startSessionAction}>
          <button className="btn-primary w-full">{openId ? "كمّل الجلسة" : "ابدأ جلسة"}</button>
        </form>
      </section>

      {parts.hour >= 17 || parts.hour < 3 ? (
        <Link href="/review/evening" className="card flex items-center gap-4 hover:border-accent/40">
          <MoonIcon className="h-8 w-8 shrink-0 text-gold" />
          <div>
            <h2 className="font-semibold">محاسبة النفس</h2>
            <p className="text-sm text-muted">{evening ? "راجعت يومك النهارده. تقدر تعدّل." : "دقيقتين تراجع فيهم يومك قبل النوم."}</p>
          </div>
        </Link>
      ) : null}

      {isWeeklyDay && (
        <Link href="/review/weekly" className="card block hover:border-accent/40">
          <h2 className="font-semibold">المراجعة الأسبوعية</h2>
          <p className="text-sm text-muted">{weekly ? "اتحفظت. تقدر تعدّل." : "النهارده يوم مراجعتك الأسبوعية."}</p>
        </Link>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">التزاماتك</h2>
          <Link href="/reminders" className="text-sm text-accent">
            التذكيرات
          </Link>
        </div>
        {commitments.length === 0 ? (
          <p className="text-sm text-muted">لسه مفيش التزامات. هتتضاف هنا من ختام كل جلسة.</p>
        ) : (
          <CommitmentList items={commitments.map((c) => ({ id: c.id, text: c.text, done: c.done }))} />
        )}
      </section>
    </div>
  );
}
