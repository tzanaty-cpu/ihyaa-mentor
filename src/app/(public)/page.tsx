import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth/session";
import { env } from "@/server/env";

export default async function Landing() {
  if (await currentUser()) redirect("/home");
  const appName = env().APP_NAME;
  return (
    <div className="space-y-8 pt-6">
      <section className="space-y-4">
        <p className="eyebrow">لطلاب الدكتور حسن عباس زكي وقرّائه</p>
        <h1 className="text-3xl font-semibold leading-snug sm:text-4xl">مرشد هادئ يساعدك على أن تحوّل ما تقرؤه إلى ممارسة يومية</h1>
        <p className="text-lg text-muted">
          {appName} مساحة تتأمل فيها حالك، وتصل فيها سيرة الدكتور حسن وكلامه بحياتك، وتخرج من كل جلسة بخطوة صغيرة وتذكير يعينك على الالتزام بها.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/login" className="btn-primary">
            ابدأ
          </Link>
          <Link href="/about" className="btn-secondary">
            ما هذا التطبيق؟
          </Link>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          ["جلسة إرشاد", "سؤال واحد في كل مرة، بهدوء، حتى تصل إلى خطوة واضحة."],
          ["خلاصة وتذكير", "تُحفظ لك خلاصة كل جلسة، ويقترح المرشد تذكيرًا لا يُعتمد إلا بموافقتك."],
          ["محاسبة النفس", "مراجعة مسائية في دقيقتين، ومراجعة أسبوعية في اليوم الذي تختاره."],
        ].map(([title, body]) => (
          <div key={title} className="card">
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted">{body}</p>
          </div>
        ))}
      </section>

      <p className="rounded-2xl bg-accent-soft px-5 py-4 text-[0.95rem]">
        {appName} مرشد بالذكاء الاصطناعي يستلهم سيرة الدكتور حسن وكتبه. ليس هو الدكتور حسن، وليس شيخًا، ولا يفتي. مجاني بالكامل، وقائم على التبرعات.
      </p>
    </div>
  );
}
