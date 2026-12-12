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
        التطبيق مجاني بالكامل، بلا إعلانات ولا اشتراك. تُغطّى تكلفته (الذكاء الاصطناعي والاستضافة) من تبرعات المحبين، ليبقى متاحًا لكل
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
        <p className="card text-muted">تُضاف تفاصيل التبرع هنا قريبًا، بعد تحديد الحساب الذي يستقبل التبرعات.</p>
      )}
      <p className="text-sm text-muted">التبرع اختياري تمامًا، ولا يغيّر شيئًا في استخدامك للتطبيق.</p>
    </div>
  );
}
