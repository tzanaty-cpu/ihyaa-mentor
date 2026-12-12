"use client";

import { useState, useTransition } from "react";
import { completeOnboardingAction } from "@/app/actions/account";

type Props = { appName: string; disclosures: { title: string; body: string }[]; defaultNickname: string };

export function OnboardingFlow({ appName, disclosures, defaultNickname }: Props) {
  const [step, setStep] = useState(0);
  const [nickname, setNickname] = useState(defaultNickname);
  const [age, setAge] = useState(false);
  const [egypt, setEgypt] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const steps = 3;
  const canFinish = nickname.trim().length >= 2 && age && egypt && accepted;

  function finish() {
    setError(undefined);
    start(async () => {
      const res = await completeOnboardingAction({
        nickname,
        ageConfirmed: age,
        residesInEgypt: egypt,
        disclosuresAccepted: accepted,
        reviewSampleOptIn: sample,
      });
      if (res && !res.ok) setError(res.message);
    });
  }

  return (
    <div>
      <div className="mb-6 flex gap-1.5" aria-hidden>
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />
        ))}
      </div>

      {step === 0 && (
        <section className="space-y-4">
          <p className="eyebrow">أهلًا بيك في {appName}</p>
          <h1 className="text-2xl font-semibold">قبل ما نبدأ، كام حاجة مهمة</h1>
          <ul className="space-y-3">
            {disclosures.map((d) => (
              <li key={d.title} className="card">
                <h2 className="font-semibold">{d.title}</h2>
                <p className="mt-1 text-[0.95rem] text-muted">{d.body}</p>
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input type="checkbox" className="mt-1.5 h-5 w-5 accent-accent" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            <span>قرأت النقاط دي وفاهمها، وموافق على <a href="/privacy" target="_blank" className="text-accent underline">سياسة الخصوصية</a> و<a href="/terms" target="_blank" className="text-accent underline">الشروط</a>.</span>
          </label>
          <button className="btn-primary w-full" disabled={!accepted} onClick={() => setStep(1)}>
            التالي
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold">نتعرّف</h1>
          <div>
            <label htmlFor="nickname" className="label">
              اسم مستعار
            </label>
            <input id="nickname" className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={30} autoComplete="nickname" />
            <p className="mt-1 text-sm text-muted">ده الاسم اللي الرفيق هيناديك بيه. مش لازم يكون اسمك الحقيقي.</p>
          </div>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input type="checkbox" className="mt-1.5 h-5 w-5 accent-accent" checked={age} onChange={(e) => setAge(e.target.checked)} />
            <span>سني ١٨ سنة أو أكتر.</span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input type="checkbox" className="mt-1.5 h-5 w-5 accent-accent" checked={egypt} onChange={(e) => setEgypt(e.target.checked)} />
            <span>أنا من طلاب الدكتور حسن وعايش في مصر.</span>
          </label>
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4">
            <input type="checkbox" className="mt-1.5 h-5 w-5 accent-accent" checked={sample} onChange={(e) => setSample(e.target.checked)} />
            <span>
              (اختياري) موافق إن المراجع الديني يراجع عينات من محادثاتي من غير ما يعرف أنا مين، عشان يحسّن الرفيق.
            </span>
          </label>
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={() => setStep(0)}>
              رجوع
            </button>
            <button className="btn-primary flex-1" disabled={!(nickname.trim().length >= 2 && age && egypt)} onClick={() => setStep(2)}>
              التالي
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold">ثبّت التطبيق على موبايلك</h1>
          <p className="text-muted">التذكيرات بتشتغل لما التطبيق يكون على الشاشة الرئيسية. على الآيفون ده ضروري.</p>
          <div className="card space-y-2">
            <h2 className="font-semibold">آيفون (Safari)</h2>
            <ol className="list-decimal space-y-1 ps-5 text-[0.95rem]">
              <li>اضغط زرار المشاركة (المربع اللي فيه سهم لفوق).</li>
              <li>اختار «إضافة إلى الشاشة الرئيسية».</li>
              <li>افتح التطبيق من الأيقونة الجديدة.</li>
            </ol>
          </div>
          <div className="card space-y-2">
            <h2 className="font-semibold">أندرويد (Chrome)</h2>
            <ol className="list-decimal space-y-1 ps-5 text-[0.95rem]">
              <li>اضغط على النقط التلاتة فوق.</li>
              <li>اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li>
            </ol>
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button className="btn-secondary" onClick={() => setStep(1)}>
              رجوع
            </button>
            <button className="btn-primary flex-1" disabled={!canFinish || pending} onClick={finish}>
              {pending ? "لحظة…" : "يلا نبدأ"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
