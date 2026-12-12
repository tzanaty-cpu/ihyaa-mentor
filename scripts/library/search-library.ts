/**
 * Try library retrieval from the command line, as the mentor would get it.
 *
 *   npm run library:search -- "أشعر أن صلاتي بلا خشوع"
 *
 * Prints book, chapter, page and the start of each passage. Private output:
 * it shows book text.
 */
import { searchPassages } from "../../src/server/library/search";

const query = process.argv.slice(2).join(" ");
if (!query) throw new Error('usage: npm run library:search -- "question"');
const hits = await searchPassages(query, { limit: 3 });
if (!hits.length) console.warn("(no passage)");
for (const h of hits) console.warn(`\n[${h.ref}] ${h.bookTitle} · ${h.chapter ?? "-"} · ${h.page}\n${h.text.slice(0, 260)}…`);
process.exit(0);
