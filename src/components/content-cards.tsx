import { supportContacts, type SupportKind } from "@content/safety";
import type { QuranView, SayingView, SessionCard } from "@/lib/mentor-view";

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const arNum = (n: number | string) => String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]!);

/** A verified saying of Dr. Hassan, always shown with its source. */
export function SayingCard({ saying, label = "من كلام الدكتور حسن عباس زكي" }: { saying: SayingView; label?: string }) {
  return (
    <figure className="rounded-2xl border border-gold/30 bg-gold-soft px-5 py-4">
      <p className="eyebrow mb-2">{label}</p>
      <blockquote className="font-reading text-lg leading-loose text-ink">{saying.text}</blockquote>
      <figcaption className="mt-2 text-sm text-muted">
        كتاب «{saying.sourceBook}»{saying.sourceDetail ? `، ${saying.sourceDetail}` : ""}
      </figcaption>
    </figure>
  );
}

/** Verified Uthmani verse text, with surah and ayah numbers. */
export function QuranCard({ quote }: { quote: QuranView }) {
  return (
    <figure className="rounded-2xl border border-accent/20 bg-accent-soft px-5 py-4">
      <p className="mb-2 text-xs font-semibold text-accent">قال الله تعالى</p>
      <blockquote className="font-quran text-2xl leading-[2.4] text-ink">
        {quote.verses.map((v) => (
          <span key={v.ayah}>
            {v.text} <span className="text-accent">﴿{arNum(v.ayah)}﴾</span>{" "}
          </span>
        ))}
      </blockquote>
      <figcaption className="mt-1 text-sm text-muted">
        سورة {quote.surahName}، {quote.fromAyah === quote.toAyah ? `الآية ${arNum(quote.fromAyah)}` : `الآيات ${arNum(quote.fromAyah)}–${arNum(quote.toAyah)}`}
      </figcaption>
    </figure>
  );
}

export function SupportCard({ kind }: { kind: SupportKind }) {
  const c = supportContacts[kind];
  const urgent = kind === "crisis" || kind === "family";
  return (
    <section
      role={urgent ? "alert" : "note"}
      className={`rounded-2xl border px-5 py-4 ${urgent ? "border-danger/30 bg-danger-soft" : "border-line bg-surface"}`}
    >
      <h3 className={`font-semibold ${urgent ? "text-danger" : "text-ink"}`}>{c.title}</h3>
      <p className="mt-1 text-[0.95rem]">{c.body}</p>
      <ul className="mt-3 space-y-2">
        {c.contacts.map((ct) => (
          <li key={ct.number} className="flex items-center justify-between gap-3">
            <span className="text-sm">{ct.label}</span>
            <a href={`tel:${ct.number}`} dir="ltr" className="btn-secondary px-4 py-1.5 font-semibold tabular-nums">
              {ct.number}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SessionCardView({ card, footer }: { card: SessionCard; footer?: React.ReactNode }) {
  return (
    <article className="card space-y-4 border-accent/20">
      <p className="eyebrow">بطاقة الجلسة</p>
      <Section title="جيت بإيه">{card.cameWith}</Section>
      <Section title="إيه اللي وضح">{card.becameClear}</Section>
      {card.decisions.length > 0 && (
        <Section title="قرارات">
          <ul className="list-disc space-y-1 pe-1 ps-5">
            {card.decisions.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </Section>
      )}
      {card.nextSteps.length > 0 && (
        <Section title="الخطوات الجاية">
          <ul className="space-y-1">
            {card.nextSteps.map((s, i) => (
              <li key={i}>
                {s.text}
                {s.when && <span className="text-muted"> · {s.when}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {card.saying && <SayingCard saying={card.saying} />}
      <Section title="هات معاك المرة الجاية">{card.bringNextTime}</Section>
      {footer}
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-accent">{title}</h4>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

const NOTICE_TEXT = {
  refusal: "معلش، مش هقدر أكمل في النقطة دي. ممكن نتكلم فيها من زاوية تانية؟",
  error: "حصلت مشكلة وأنا بحاول أرد. جرّب تبعت رسالتك تاني بعد شوية.",
  busy: "الخدمة مشغولة دلوقتي. جرّب تاني بعد دقيقة.",
  daily_limit: "وصلت لحد الرسائل النهارده. نكمل بكرة إن شاء الله، وخد وقتك في التأمل.",
  truncated: "الرد اتقطع. ممكن تطلب مني أكمّل.",
} as const;

export function Notice({ code }: { code: keyof typeof NOTICE_TEXT }) {
  return <p className="rounded-xl bg-paper px-4 py-2 text-sm text-muted">{NOTICE_TEXT[code]}</p>;
}
