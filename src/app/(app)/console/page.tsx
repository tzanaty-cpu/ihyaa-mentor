import type { Metadata } from "next";
import Link from "next/link";
import { sourceBooks } from "@content/books";
import { requireReviewer } from "@/server/auth/session";
import { listAllSayings, listQualityFlags, listReports } from "@/server/services/reports";
import { candidatePassages, libraryStats, searchPassages, type Passage } from "@/server/library/search";
import { proposedPassageIds } from "@/server/services/library";
import { PageHeader } from "@/components/page-header";
import { Notice, QuranCard, SayingCard, SupportCard } from "@/components/content-cards";
import { ProposeSayingForm, ReportActions, SayingForm, SayingStatusButtons } from "./console-forms";

export const metadata: Metadata = { title: "لوحة المراجعة" };

const REASON: Record<string, string> = {
  wrong_quote: "قول أو آية غير صحيحة",
  religious_error: "خطأ ديني",
  harmful: "مؤذٍ أو خطِر",
  tone: "الأسلوب",
  other: "أخرى",
};
const STATUS: Record<string, string> = { draft: "مسودة", approved: "معتمد", retired: "موقوف" };
const fmt = new Intl.DateTimeFormat("ar-EG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Cairo" });

const TABS = ["reports", "sayings", "library", "quality"] as const;

export default async function ConsolePage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  await requireReviewer();
  const params = await searchParams;
  const tab = TABS.find((t) => t === params.tab) ?? "reports";
  return (
    <div className="space-y-5">
      <PageHeader title="لوحة المراجعة" lead="البلاغات على الردود، وأقوال الدكتور حسن المعتمدة، ومكتبة كتبه، وفحوص الجودة الآلية." />
      <nav className="flex gap-2" aria-label="أقسام اللوحة">
        <Link href="/console" aria-current={tab === "reports" ? "page" : undefined} className={tab === "reports" ? "btn-primary" : "btn-secondary"}>
          البلاغات
        </Link>
        <Link href="/console?tab=sayings" aria-current={tab === "sayings" ? "page" : undefined} className={tab === "sayings" ? "btn-primary" : "btn-secondary"}>
          الأقوال
        </Link>
        <Link href="/console?tab=library" aria-current={tab === "library" ? "page" : undefined} className={tab === "library" ? "btn-primary" : "btn-secondary"}>
          المكتبة
        </Link>
        <Link href="/console?tab=quality" aria-current={tab === "quality" ? "page" : undefined} className={tab === "quality" ? "btn-primary" : "btn-secondary"}>
          الجودة
        </Link>
      </nav>
      {tab === "reports" ? <Reports /> : tab === "sayings" ? <Sayings /> : tab === "library" ? <Library q={params.q ?? ""} /> : <Quality />}
    </div>
  );
}

async function Reports() {
  const reports = await listReports("open");
  if (reports.length === 0) return <p className="text-muted">لا توجد بلاغات مفتوحة.</p>;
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
                  [خلاصة جلسة]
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

const FLAG: Record<string, string> = {
  multi_question: "أكثر من سؤال في رد واحد",
  unverified_quote: "اقتباس غير موجود في القائمة الموثّقة",
  impersonation: "تحدّث كأنه الدكتور حسن",
  safety_hit: "فحص السلامة",
  library_verbatim: "نقل نصًّا طويلًا من الكتب حرفيًا",
};

async function Library({ q }: { q: string }) {
  const query = q.trim().slice(0, 200);
  const [stats, proposed] = await Promise.all([libraryStats(), proposedPassageIds()]);
  const results: (Passage & { retrievals?: number })[] = query
    ? await searchPassages(query, { limit: 15, minTerms: 1 })
    : await candidatePassages(20, proposed);
  return (
    <div className="space-y-5">
      <section className="card space-y-3">
        <p className="text-sm text-muted">
          نصوص الكتب مقروءة آليًا من النسخ المصوّرة، وقد تحتوي أخطاء قراءة. لا يراها الطلاب؛ يأخذ المرشد منها مقاطع قصيرة يستعين بها دون أن
          يقتبسها. لا يُقتبس إلا ما اعتُمد في تبويب الأقوال.
        </p>
        {stats.length === 0 ? (
          <p className="text-sm">المكتبة فارغة. شغّل استيراد الكتب (انظر README).</p>
        ) : (
          <ul className="flex flex-wrap gap-2 text-sm">
            {stats.map((b) => (
              <li key={b.slug} className="chip">
                {b.title} · {b.passages} مقطعًا
              </li>
            ))}
          </ul>
        )}
        <form className="flex gap-2" action="/console">
          <input type="hidden" name="tab" value="library" />
          <input name="q" defaultValue={query} className="input" placeholder="ابحث في الكتب: الصبر، التوبة، الذكر…" maxLength={200} />
          <button className="btn-primary">بحث</button>
        </form>
      </section>
      <h2 className="font-semibold">{query ? `نتائج «${query}»` : "مقترحات: أكثر المقاطع التي استعان بها المرشد"}</h2>
      {results.length === 0 ? (
        <p className="text-muted">{query ? "لا نتائج." : "لا مقترحات بعد. تظهر هنا المقاطع التي يستعين بها المرشد في الجلسات."}</p>
      ) : (
        <ul className="space-y-3">
          {results.map((p) => (
            <li key={p.id} className="card space-y-2">
              <p className="text-sm text-muted">
                {p.bookTitle}
                {p.chapter ? ` · ${p.chapter}` : ""} · {p.page}
                {p.retrievals ? ` · استعان به المرشد ${p.retrievals} مرة` : ""}
              </p>
              <p className="whitespace-pre-wrap font-reading">{p.text}</p>
              {proposed.includes(p.id) ? (
                <p className="text-sm text-muted">اقتُرح منه قول من قبل.</p>
              ) : (
                <ProposeSayingForm passageId={p.id} text={p.text} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function Quality() {
  const { recent, byVersion } = await listQualityFlags();
  if (recent.length === 0) return <p className="text-muted">لا توجد ملاحظات جودة بعد.</p>;
  return (
    <div className="space-y-5">
      <section className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <caption className="px-5 pt-4 text-start font-semibold">حسب نسخة التعليمات</caption>
          <thead className="text-muted">
            <tr>
              <th className="px-5 py-2 text-start font-medium">النسخة</th>
              <th className="px-5 py-2 text-start font-medium">النوع</th>
              <th className="px-5 py-2 text-start font-medium">العدد</th>
            </tr>
          </thead>
          <tbody>
            {byVersion.map((r) => (
              <tr key={`${r.promptVersion}-${r.kind}`} className="border-t border-line">
                <td dir="ltr" className="px-5 py-2 text-start font-mono text-xs">
                  {r.promptVersion ?? "—"}
                </td>
                <td className="px-5 py-2">{FLAG[r.kind] ?? r.kind}</td>
                <td className="px-5 py-2 tabular-nums">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <ul className="space-y-2">
        {recent.map((f) => (
          <li key={f.id} className="card py-3">
            <p className="text-sm text-muted">
              {FLAG[f.kind] ?? f.kind} · {fmt.format(f.createdAt)}
            </p>
            <p className="mt-1 font-reading">{f.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
