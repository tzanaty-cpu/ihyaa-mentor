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
        رفيق للتأمل والالتزام لطلاب الدكتور حسن عباس زكي، مبني على كتبه. ملكيته مشتركة بين مؤسسه و«إحياء»، المنبثقة من مؤسسة الدكتور حسن
        عباس زكي للتنمية. مجاني بالكامل وقائم على التبرعات، بلا إعلانات.
      </p>
      <h2>اللي لازم تعرفه</h2>
      <ul>
        {disclosures.map((d) => (
          <li key={d.title}>
            <strong>{d.title}:</strong> {d.body}
          </li>
        ))}
      </ul>
      <h2>الكتب اللي بيستند لها</h2>
      <ul>
        {sourceBooks.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      <h2>المراجعة</h2>
      <p>
        مراجع ديني معتمد بيراجع قائمة الأقوال قبل ظهورها، وبيراجع الردود اللي المستخدمين بيبلّغوا عنها بزرار «بلّغ عن الرد». ولو وافقت، ممكن
        يراجع عينات من المحادثات من غير أسماء.
      </p>
    </Prose>
  );
}
