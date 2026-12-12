import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { localDate } from "@/lib/time";
import { requireUser } from "@/server/auth/session";
import { getReview, questionsFor, type ReviewKind } from "@/server/services/reviews";
import { PageHeader } from "@/components/page-header";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "المراجعة" };

const COPY: Record<ReviewKind, { title: string; lead: string }> = {
  evening: { title: "محاسبة النفس", lead: "دقيقتين بهدوء قبل النوم. اكتب اللي يجي في بالك، ولو كلمة." },
  weekly: { title: "المراجعة الأسبوعية", lead: "نظرة على أسبوعك كله، من غير قسوة على نفسك." },
};

export default async function ReviewPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== "evening" && kind !== "weekly") notFound();
  const user = await requireUser();
  const existing = await getReview(user.id, kind, localDate(new Date(), user.timezone));
  return (
    <div>
      <PageHeader title={COPY[kind].title} lead={COPY[kind].lead} />
      <ReviewForm kind={kind} questions={questionsFor(kind)} existing={existing} />
    </div>
  );
}
