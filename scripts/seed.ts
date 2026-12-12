/**
 * Development seed: placeholder sayings so the saying-of-the-day and
 * citation flows can be exercised locally. The texts are clearly labelled
 * as placeholders and are NOT Dr. Hassan's words. Refuses to run against
 * anything that looks like production.
 */
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
if (process.env.NODE_ENV === "production" || (process.env.APP_URL ?? "").startsWith("https://")) {
  console.error("Refusing to seed placeholder content into a production-like environment.");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });
const placeholders = [
  { text: "[نص تجريبي للتطوير، ليس من كلام الدكتور حسن] الصبر باب الفرج.", tags: ["الصبر", "البلاء"] },
  { text: "[نص تجريبي للتطوير، ليس من كلام الدكتور حسن] النية الصادقة تسبق العمل.", tags: ["النية"] },
  { text: "[نص تجريبي للتطوير، ليس من كلام الدكتور حسن] محاسبة النفس كل ليلة طريق للصفاء.", tags: ["المحاسبة", "الليل"] },
];
for (const p of placeholders) {
  await sql`insert into sayings (text, source_book, source_detail, tags, status, approved_at)
            select ${p.text}, 'وصيتي', 'نص تجريبي', ${p.tags}, 'approved', now()
            where not exists (select 1 from sayings where text = ${p.text})`;
}
await sql.end();
console.warn(`Seeded ${placeholders.length} placeholder sayings.`);
