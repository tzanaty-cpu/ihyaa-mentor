import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { listCards } from "@/server/services/cards";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "البطاقات" };
const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "long", timeZone: "Africa/Cairo" });

export default async function CardsPage() {
  const user = await requireUser();
  const cards = await listCards(user.id);
  return (
    <div>
      <PageHeader title="بطاقات الجلسات" lead="خلاصة كل جلسة، ترجعلها قبل الجلسة الجاية." />
      {cards.length === 0 ? (
        <p className="text-muted">البطاقة بتتحفظ لما تختم الجلسة مع الرفيق.</p>
      ) : (
        <ul className="space-y-3">
          {cards.map((c) => (
            <li key={c.id}>
              <Link href={`/cards/${c.id}`} className="card block hover:border-accent/40">
                <p className="text-sm text-muted">{fmt.format(c.createdAt)}</p>
                <p className="mt-1 line-clamp-2 font-reading text-lg">{c.card.becameClear}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
