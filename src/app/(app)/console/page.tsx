import type { Metadata } from "next";
import Link from "next/link";
import { sourceBooks } from "@content/books";
import { requireReviewer } from "@/server/auth/session";
import { listAllSayings, listReports } from "@/server/services/reports";
import { PageHeader } from "@/components/page-header";
import { Notice, QuranCard, SayingCard, SupportCard } from "@/components/content-cards";
import { ReportActions, SayingForm, SayingStatusButtons } from "./console-forms";

export const metadata: Metadata = { title: "لوحة المراجعة" };

const REASON: Record<string, string> = {
  wrong_quote: "قول أو آية غلط",
  religious_error: "خطأ ديني",
  harmful: "مؤذي أو خطر",
  tone: "الأسلوب",
  other: "أخرى",
};
const STATUS: Record<string, string> = { draft: "مسودة", approved: "معتمد", retired: "موقوف" };
const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });

export default async function ConsolePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireReviewer();
  const tab = (await searchParams).tab === "sayings" ? "sayings" : "reports";
  return (
    <div className="space-y-5">
      <PageHeader title="لوحة المراجعة" lead="البلاغات على الردود، وقائمة أقوال الدكتور حسن المعتمدة." />
      <nav className="flex gap-2" aria-label="أقسام اللوحة">
        <Link href="/console" aria-current={tab === "reports" ? "page" : undefined} className={tab === "reports" ? "btn-primary" : "btn-secondary"}>
          البلاغات
        </Link>
        <Link href="/console?tab=sayings" aria-current={tab === "sayings" ? "page" : undefined} className={tab === "sayings" ? "btn-primary" : "btn-secondary"}>
          الأقوال
        </Link>
      </nav>
      {tab === "reports" ? <Reports /> : <Sayings />}
    </div>
  );
}

async function Reports() {
  const reports = await listReports("open");
  if (reports.length === 0) return <p className="text-muted">مفيش بلاغات مفتوحة.</p>;
  return (
    <ul className="space-y-4">
      {reports.map((r) => (
        <li key={r.id} className="card space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="rounded-full bg-danger-soft px-3 py-0.5 text-danger">{REASON[r.reason] ?? r.reason}</span>
            <span className="text-muted">{fmt.format(r.createdAt)}</span>
          </div>
          <div className="space-y-2 rounded-xl bg-paper p-3">
            {r.excerpt.map((p, i) =>
              p.type === "text" ? (
                <p key={i} className="whitespace-pre-wrap font-reading">
                  {p.text}
                </p>
              ) : p.type === "saying" ? (
                <SayingCard key={i} saying={p.saying} />
              ) : p.type === "quran" ? (
                <QuranCard key={i} quote={p.quote} />
              ) : p.type === "support" ? (
                <SupportCard key={i} kind={p.kind} />
              ) : p.type === "notice" ? (
                <Notice key={i} code={p.code} />
              ) : (
                <p key={i} className="text-sm text-muted">
                  [بطاقة جلسة]
                </p>
              ),
            )}
          </div>
          {r.note && (
            <p className="text-sm">
              <span className="font-semibold">ملاحظة المستخدم: </span>
              {r.note}
            </p>
          )}
          <ReportActions id={r.id} />
        </li>
      ))}
    </ul>
  );
}

async function Sayings() {
  const all = await listAllSayings();
  return (
    <div className="space-y-5">
      <SayingForm books={[...sourceBooks]} />
      <ul className="space-y-3">
        {all.map((s) => (
          <li key={s.id} className="card space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span
                className={`rounded-full px-3 py-0.5 ${s.status === "approved" ? "bg-accent-soft text-accent" : s.status === "draft" ? "bg-gold-soft text-gold" : "bg-paper text-muted"}`}
              >
                {STATUS[s.status]}
              </span>
              {s.approvedAt && (
                <span className="text-muted">
                  اعتمده {s.approvedByNickname ?? "مراجع"} · {fmt.format(s.approvedAt)}
                </span>
              )}
            </div>
            <p className="font-reading text-lg">{s.text}</p>
            <p className="text-sm text-muted">
              «{s.sourceBook}»{s.sourceDetail ? `، ${s.sourceDetail}` : ""}
              {s.tags.length > 0 && ` · ${s.tags.join("، ")}`}
            </p>
            <SayingStatusButtons id={s.id} status={s.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
