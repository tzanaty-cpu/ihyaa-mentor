import "server-only";
import { and, desc, eq, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { BOOKS } from "@content/library/books";
import { db } from "@/server/db/client";
import { libraryBooks, libraryPassages } from "@/server/db/schema";
import { pageLabel } from "@/lib/library-text";
import { libraryTerms, variants } from "./terms";

/**
 * Retrieval over the library (OCR text of Dr. Hassan's books). Server-only:
 * passages go to the model inside a turn and to reviewers in the console,
 * never to a student's browser.
 */

export type Passage = {
  id: string;
  ref: string;
  bookSlug: string;
  bookTitle: string;
  bookNote: string | null;
  chapter: string | null;
  pdfPage: number;
  printedPage: number | null;
  page: string;
  text: string;
};

const vector = sql`to_tsvector('simple', ${libraryPassages.searchText})`;

function tsquery(terms: string[]): SQL {
  // Terms are letters and digits only (libraryTerms normalises everything else away).
  return sql`to_tsquery('simple', ${terms
    .flatMap(variants)
    .map((t) => `${t}:*`)
    .join(" | ")})`;
}

const NOTES = new Map(BOOKS.map((b) => [b.slug, b.note ?? null]));

function toPassage(r: {
  id: string;
  seq: number;
  bookSlug: string;
  bookTitle: string;
  chapter: string | null;
  pdfPage: number;
  printedPage: number | null;
  text: string;
}): Passage {
  return {
    id: r.id,
    ref: `${r.bookSlug}:${r.seq}`,
    bookSlug: r.bookSlug,
    bookTitle: r.bookTitle,
    bookNote: NOTES.get(r.bookSlug) ?? null,
    chapter: r.chapter,
    pdfPage: r.pdfPage,
    printedPage: r.printedPage,
    page: pageLabel(r),
    text: r.text,
  };
}

const columns = {
  id: libraryPassages.id,
  seq: libraryPassages.seq,
  bookSlug: libraryPassages.bookSlug,
  bookTitle: libraryBooks.title,
  chapter: libraryPassages.chapter,
  pdfPage: libraryPassages.pdfPage,
  printedPage: libraryPassages.printedPage,
  text: libraryPassages.text,
  searchText: libraryPassages.searchText,
};

/** Document frequency per term, cached until the library's size changes (a re-import). */
const dfCache = { total: -1, map: new Map<string, number>() };

async function documentFrequencies(terms: string[]): Promise<{ total: number; df: Map<string, number> }> {
  const [{ total }] = (await db()
    .select({ total: sql<number>`count(*)::int` })
    .from(libraryPassages)) as [{ total: number }];
  if (Number(total) !== dfCache.total) {
    dfCache.total = Number(total);
    dfCache.map.clear();
  }
  const missing = terms.filter((t) => !dfCache.map.has(t));
  if (missing.length) {
    const [row] = await db()
      .select(Object.fromEntries(missing.map((t, i) => [`t${i}`, sql<number>`count(*) filter (where ${vector} @@ ${tsquery([t])})::int`])))
      .from(libraryPassages);
    missing.forEach((t, i) => dfCache.map.set(t, Number((row as Record<string, number>)[`t${i}`] ?? 0)));
    if (dfCache.map.size > 5000) dfCache.map.clear();
  }
  return { total: dfCache.total, df: dfCache.map };
}

/**
 * Passages most relevant to `query`. Postgres full-text search finds every
 * passage sharing a term; each is scored by the rarity (IDF) of the distinct
 * query terms it contains, so "خشوع" outweighs "قلب", and one common word
 * alone does not pull a passage in. `extra` are added search terms (for
 * example from the query expander), weighed like the student's own words.
 */
export async function searchPassages(
  query: string,
  opts: { limit?: number; excludeRefs?: string[]; minTerms?: number; book?: string; extra?: string[] } = {},
): Promise<Passage[]> {
  const terms = [...new Set([...libraryTerms(query, 12), ...libraryTerms((opts.extra ?? []).join(" "), 10)])];
  if (terms.length === 0) return [];
  const limit = opts.limit ?? 3;
  const minTerms = Math.min(opts.minTerms ?? 2, terms.length);
  const q = tsquery(terms);
  const filters: SQL[] = [sql`${vector} @@ ${q}`];
  if (opts.book) filters.push(eq(libraryPassages.bookSlug, opts.book));
  const excludeSeqs = (opts.excludeRefs ?? []).map((r) => r.split(":")).filter((p) => p.length === 2);
  if (excludeSeqs.length) {
    filters.push(
      sql`not ((${libraryPassages.bookSlug}, ${libraryPassages.seq}) in (${sql.join(
        excludeSeqs.map(([b, s]) => sql`(${b}, ${Number(s)})`),
        sql`, `,
      )}))`,
    );
  }
  const allVariants = [...new Set(terms.flatMap(variants))];
  const [{ total, df }, rows] = await Promise.all([
    documentFrequencies(allVariants),
    db()
      .select({ ...columns, rank: sql<number>`ts_rank_cd(${vector}, ${q}, 1)` })
      .from(libraryPassages)
      .innerJoin(libraryBooks, eq(libraryBooks.slug, libraryPassages.bookSlug))
      .where(and(...filters))
      .orderBy(desc(sql`ts_rank_cd(${vector}, ${q}, 1)`))
      .limit(400),
  ]);
  const idf = (v: string) => Math.log((total + 1) / ((df.get(v) ?? 0) + 1));

  const scored = rows
    .map((r) => {
      const words = r.searchText.split(" ");
      // Each student term counts once, by its rarest variant found in the passage.
      const weights = terms.map((t) => Math.max(0, ...variants(t).filter((v) => words.some((w) => w.startsWith(v))).map(idf)));
      const matched = weights.filter((w) => w > 0).length;
      return { r, matched, score: weights.reduce((a, b) => a + b, 0) };
    })
    .filter((x) => x.matched >= minTerms)
    .sort((a, b) => b.score - a.score || Number(b.r.rank) - Number(a.r.rank));
  return scored.slice(0, limit).map((x) => toPassage(x.r));
}

/** Counts how often each passage reached the mentor: a signal for candidate sayings. */
export async function noteRetrieval(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db()
    .update(libraryPassages)
    .set({ retrievals: sql`${libraryPassages.retrievals} + 1` })
    .where(inArray(libraryPassages.id, ids));
}

export async function getPassage(id: string): Promise<Passage | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const [row] = await db()
    .select(columns)
    .from(libraryPassages)
    .innerJoin(libraryBooks, eq(libraryBooks.slug, libraryPassages.bookSlug))
    .where(eq(libraryPassages.id, id))
    .limit(1);
  return row ? toPassage(row) : undefined;
}

/** Passages the mentor was given most often, not yet proposed as sayings: candidates for the reviewer. */
export async function candidatePassages(
  limit = 20,
  skipIds: string[] = [],
): Promise<(Passage & { retrievals: number })[]> {
  const rows = await db()
    .select({ ...columns, retrievals: libraryPassages.retrievals })
    .from(libraryPassages)
    .innerJoin(libraryBooks, eq(libraryBooks.slug, libraryPassages.bookSlug))
    .where(
      and(
        sql`${libraryPassages.retrievals} > 0`,
        skipIds.length ? notInArray(libraryPassages.id, skipIds) : undefined,
      ),
    )
    .orderBy(desc(libraryPassages.retrievals))
    .limit(limit);
  return rows.map((r) => ({ ...toPassage(r), retrievals: r.retrievals }));
}

export async function libraryStats(): Promise<
  {
    slug: string;
    title: string;
    pages: number;
    passages: number;
    pageOffset: number | null;
  }[]
> {
  const rows = await db()
    .select({
      slug: libraryBooks.slug,
      title: libraryBooks.title,
      pages: libraryBooks.pages,
      pageOffset: libraryBooks.pageOffset,
      passages: sql<number>`(select count(*)::int from ${libraryPassages} where ${libraryPassages.bookSlug} = ${libraryBooks.slug})`,
    })
    .from(libraryBooks)
    .orderBy(libraryBooks.title);
  return rows.map((r) => ({ ...r, passages: Number(r.passages) }));
}
