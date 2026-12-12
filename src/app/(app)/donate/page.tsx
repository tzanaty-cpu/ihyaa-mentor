import type { Metadata } from "next";
import { env } from "@/server/env";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "ادعم المشروع" };

export default function DonatePage() {
  const { DONATION_URL, DONATION_DETAILS } = env();
  return (
    <div className="space-y-5">
      <PageHeader title="ادعم المشروع" />
      <p className="font-reading text-lg leading-loose">
        التطبيق مجاني بالكامل، من غير إعلانات ومن غير اشتراك. تكلفته (الذكاء الاصطناعي والاستضافة) بتتغطّى من تبرعات المحبين، عشان يفضل متاح لكل
        طلاب الدكتور حسن.
      </p>
      {DONATION_URL || DONATION_DETAILS ? (
        <div className="card space-y-3">
          {DONATION_DETAILS && <p className="whitespace-pre-line">{DONATION_DETAILS}</p>}
          {DONATION_URL && (
            <a href={DONATION_URL} target="_blank" rel="noopener noreferrer" className="btn-primary">
              تبرّع
            </a>
          )}
        </div>
      ) : (
        <p className="card text-muted">تفاصيل التبرع هتتضاف هنا قريبًا، بعد ما يتحدد الحساب اللي هيستقبل التبرعات.</p>
      )}
      <p className="text-sm text-muted">التبرع اختياري تمامًا، ومش بيغيّر أي حاجة في استخدامك للتطبيق.</p>
    </div>
  );
}
