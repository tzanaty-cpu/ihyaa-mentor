import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { isUuid } from "@/server/content/sayings";
import { getCard } from "@/server/services/cards";
import { SessionCardView } from "@/components/content-cards";
import { CardActions } from "./card-actions";

export const metadata: Metadata = { title: "خلاصة الجلسة" };

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requireUser();
  const card = await getCard(user.id, id);
  if (!card) notFound();
  const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "full", timeZone: user.timezone });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{fmt.format(card.createdAt)}</p>
      <SessionCardView card={card.card} />
      <CardActions cardId={card.id} />
      <Link href={`/chat/${card.conversationId}`} className="btn-ghost print:hidden">
        افتح الجلسة
      </Link>
    </div>
  );
}
