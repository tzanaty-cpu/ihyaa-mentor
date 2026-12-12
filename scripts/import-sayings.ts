/**
 * Imports Dr. Hassan's sayings from the mentor skill's verified list
 * (content/mentor/references/sayings.md) into the sayings table as DRAFTS.
 * A reviewer approves each one in the console before it is shown as the
 * saying of the day. Safe to run again: existing texts are skipped.
 *
 *   npm run sayings:import
 */
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { parseSayingsMd } from "../src/lib/sayings-md";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const md = await readFile(new URL("../content/mentor/references/sayings.md", import.meta.url), "utf8");
const items = parseSayingsMd(md);
const sql = postgres(url, { max: 1 });
let added = 0;
for (const s of items) {
  const rows = await sql`insert into sayings (text, source_book, source_detail, tags, status)
            select ${s.text}, ${s.sourceBook}, ${s.sourceDetail}, ${[s.section]}, 'draft'
            where not exists (select 1 from sayings where text = ${s.text})
            returning id`;
  added += rows.length;
}
await sql.end();
console.warn(`Read ${items.length} sayings; added ${added} new drafts for review.`);
