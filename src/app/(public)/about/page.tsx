import type { Metadata } from "next";
import { sourceBooks } from "@content/books";
import { disclosures } from "@content/disclosures";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "عن التطبيق" };

export default function AboutPage() {
  return (
    <Prose>
      <h1>عن التطبيق</h1>
      <p>
        إحياء مرشد بالذكاء الاصطناعي لطلاب الدكتور حسن عباس زكي وقرّائه، يستلهم سيرته وكتبه. ملكيته مشتركة بين مؤسسه و«إحياء»، المنبثقة من
        مؤسسة الدكتور حسن عباس زكي للتنمية. مجاني بالكامل وقائم على التبرعات، بلا إعلانات.
      </p>
      <h2>ما ينبغي أن تعرفه</h2>
      <ul>
        {disclosures.map((d) => (
          <li key={d.title}>
            <strong>{d.title}:</strong> {d.body}
          </li>
        ))}
      </ul>
      <h2>الكتب التي يستند إليها</h2>
      <ul>
        {sourceBooks.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      <h2>المراجعة</h2>
      <p>
        يراجع مراجع ديني معتمد قائمة الأقوال الموثّقة، والردود التي يبلّغ عنها المستخدمون بزر «بلّغ عن الرد». ويُفحص كل اقتباس في ردود
        المرشد آليًا للتأكد من مطابقته للقائمة. وإن وافقت، يمكن أن يراجع عينات من الجلسات دون أسماء.
      </p>
    </Prose>
  );
}
