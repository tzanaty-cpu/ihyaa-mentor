"use client";

import { useState, useTransition } from "react";
import { completeOnboardingAction } from "@/app/actions/account";

type Prefs = {
  nickname: string;
  language: "ar" | "en";
  register: "msa" | "egyptian";
  spiritualPref: "none" | "light" | "full" | null;
  reviewSampleOptIn: boolean;
};
type Props = {
  appName: string;
  disclosures: { title: string; body: string }[];
  defaults: Prefs;
  returning: boolean;
};

const SPIRITUAL: {
  value: Prefs["spiritualPref"];
  label: string;
  hint: string;
}[] = [
  {
    value: "full",
    label: "بحضور كامل",
    hint: "آية أو قول للدكتور حسن حين يناسب الموقف، وصلة بالله في التأمل.",
  },
  {
    value: "light",
    label: "بقدر خفيف",
    hint: "إشارة روحية قصيرة أحيانًا، والتركيز على العملي.",
  },
  {
    value: "none",
    label: "بلا بُعد ديني",
    hint: "حكمة عامة من سيرته فقط، بلا آيات ولا أحاديث.",
  },
  { value: null, label: "اسألني في الجلسة", hint: "يسألك المرشد في أول جلسة." },
];

export function OnboardingFlow({
  appName,
  disclosures,
  defaults,
  returning,
}: Props) {
  const [step, setStep] = useState(0);
  const [p, setP] = useState<Prefs>(defaults);
  const [age, setAge] = useState(returning);
  const [egypt, setEgypt] = useState(returning);
  const [accepted, setAccepted] = useState(false);
  const [history, setHistory] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const steps = 4;
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) =>
    setP((prev) => ({ ...prev, [k]: v }));
  const canFinish =
    p.nickname.trim().length >= 2 && age && egypt && accepted && history;

  function finish() {
    setError(undefined);
    start(async () => {
      const res = await completeOnboardingAction({
        nickname: p.nickname,
        ageConfirmed: age,
        residesInEgypt: egypt,
        disclosuresAccepted: accepted,
        historyConsent: history,
        reviewSampleOptIn: p.reviewSampleOptIn,
        language: p.language,
        register: p.register,
        spiritualPref: p.spiritualPref,
      });
      if (res && !res.ok) setError(res.message);
    });
  }

  return (
    <div>
      <div className="mb-6 flex gap-1.5" aria-hidden>
        {Array.from({ length: steps }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`}
          />
        ))}
      </div>

      {step === 0 && (
        <section className="space-y-4">
          <p className="eyebrow">مرحبًا بك في {appName}</p>
          <h1 className="text-2xl font-semibold">
            {returning
              ? "تحديث في الشروط قبل أن نكمل"
              : "قبل أن نبدأ، بعض الأمور المهمة"}
          </h1>
          <ul className="space-y-3">
            {disclosures.map((d) => (
              <li key={d.title} className="card">
                <h2 className="font-semibold">{d.title}</h2>
                <p className="mt-1 text-[0.95rem] text-muted">{d.body}</p>
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input
              type="checkbox"
              className="mt-1.5 h-5 w-5 accent-accent"
              checked={history}
              onChange={(e) => setHistory(e.target.checked)}
            />
            <span>
              أوافق على حفظ جلساتي في حسابي ما دام قائمًا، وأعرف أن بإمكاني حذف
              أي جلسة أو حذف كل شيء.
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input
              type="checkbox"
              className="mt-1.5 h-5 w-5 accent-accent"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            <span>
              قرأت هذه النقاط وفهمتها، وأوافق على{" "}
              <a
                href="/privacy"
                target="_blank"
                className="text-accent underline"
              >
                سياسة الخصوصية
              </a>{" "}
              و
              <a
                href="/terms"
                target="_blank"
                className="text-accent underline"
              >
                الشروط
              </a>
              .
            </span>
          </label>
          <button
            className="btn-primary w-full"
            disabled={!accepted || !history}
            onClick={() => setStep(1)}
          >
            التالي
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold">لنتعارف</h1>
          <div>
            <label htmlFor="nickname" className="label">
              اسم مستعار
            </label>
            <input
              id="nickname"
              className="input"
              value={p.nickname}
              onChange={(e) => set("nickname", e.target.value)}
              maxLength={30}
              autoComplete="nickname"
            />
            <p className="mt-1 text-sm text-muted">
              بهذا الاسم يناديك المرشد. لا يلزم أن يكون اسمك الحقيقي.
            </p>
          </div>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input
              type="checkbox"
              className="mt-1.5 h-5 w-5 accent-accent"
              checked={age}
              onChange={(e) => setAge(e.target.checked)}
            />
            <span>عمري ١٨ سنة أو أكثر.</span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input
              type="checkbox"
              className="mt-1.5 h-5 w-5 accent-accent"
              checked={egypt}
              onChange={(e) => setEgypt(e.target.checked)}
            />
            <span>أنا من طلاب الدكتور حسن أو قرّائه، وأقيم في مصر.</span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input
              type="checkbox"
              className="mt-1.5 h-5 w-5 accent-accent"
              checked={p.reviewSampleOptIn}
              onChange={(e) => set("reviewSampleOptIn", e.target.checked)}
            />
            <span>
              (اختياري) أوافق على أن يراجع المراجع الديني عينات من جلساتي دون أن
              يعرف هويتي، لتحسين المرشد.
            </span>
          </label>
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={() => setStep(0)}>
              رجوع
            </button>
            <button
              className="btn-primary flex-1"
              disabled={!(p.nickname.trim().length >= 2 && age && egypt)}
              onClick={() => setStep(2)}
            >
              التالي
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5">
          <h1 className="text-2xl font-semibold">كيف تحب أن نتحدث؟</h1>
          <fieldset className="space-y-2">
            <legend className="label">لغة الجلسات</legend>
            <Choice
              name="language"
              checked={p.language === "ar"}
              onChange={() => set("language", "ar")}
              label="العربية"
            />
            <Choice
              name="language"
              checked={p.language === "en"}
              onChange={() => set("language", "en")}
              label="English"
              hint="The mentor will speak English; the interface stays in Arabic for now."
            />
          </fieldset>
          {p.language === "ar" && (
            <fieldset className="space-y-2">
              <legend className="label">أسلوب المرشد</legend>
              <Choice
                name="register"
                checked={p.register === "msa"}
                onChange={() => set("register", "msa")}
                label="عربية فصحى بسيطة"
              />
              <Choice
                name="register"
                checked={p.register === "egyptian"}
                onChange={() => set("register", "egyptian")}
                label="عامية مصرية"
              />
            </fieldset>
          )}
          <fieldset className="space-y-2">
            <legend className="label">البعد الروحي في الجلسات</legend>
            {SPIRITUAL.map((o) => (
              <Choice
                key={String(o.value)}
                name="spiritual"
                checked={p.spiritualPref === o.value}
                onChange={() => set("spiritualPref", o.value)}
                label={o.label}
                hint={o.hint}
              />
            ))}
          </fieldset>
          <p className="text-sm text-muted">
            يمكنك تغيير ذلك في أي وقت من الإعدادات.
          </p>
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={() => setStep(1)}>
              رجوع
            </button>
            <button className="btn-primary flex-1" onClick={() => setStep(3)}>
              التالي
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold">ثبّت التطبيق على هاتفك</h1>
          <p className="text-muted">
            تعمل التذكيرات حين يكون التطبيق على الشاشة الرئيسية، وهذا ضروري على
            الآيفون. ويمكنك أيضًا أن تختار التذكير بالبريد الإلكتروني.
          </p>
          <div className="card space-y-2">
            <h2 className="font-semibold">آيفون (Safari)</h2>
            <ol className="list-decimal space-y-1 ps-5 text-[0.95rem]">
              <li>اضغط زر المشاركة (المربع الذي فيه سهم إلى أعلى).</li>
              <li>اختر «إضافة إلى الشاشة الرئيسية».</li>
              <li>افتح التطبيق من الأيقونة الجديدة.</li>
            </ol>
          </div>
          <div className="card space-y-2">
            <h2 className="font-semibold">أندرويد (Chrome)</h2>
            <ol className="list-decimal space-y-1 ps-5 text-[0.95rem]">
              <li>اضغط النقاط الثلاث في الأعلى.</li>
              <li>اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li>
            </ol>
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={() => setStep(2)}>
              رجوع
            </button>
            <button
              className="btn-primary flex-1"
              disabled={!canFinish || pending}
              onClick={finish}
            >
              {pending ? "لحظة…" : "لنبدأ"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Choice({
  name,
  checked,
  onChange,
  label,
  hint,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-xl border p-4 ${checked ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-1.5 h-5 w-5 accent-accent"
      />
      <span>
        <span dir="auto" className="font-medium">
          {label}
        </span>
        {hint && (
          <span dir="auto" className="mt-0.5 block text-sm text-muted">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
