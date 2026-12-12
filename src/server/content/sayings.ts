import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { sayings, type Saying } from "@/server/db/schema";
import { normalizeArabic, tokens } from "./arabic";

/**
 * Sayings are the only words of Dr. Hassan the app ever shows as quotes.
 * Every read here filters on status = 'approved': drafts and retired
 * sayings never reach the mentor or a student.
 */

export type PublicSaying = Pick<Saying, "id" | "text" | "sourceBook" | "sourceDetail">;

const publicColumns = {
  id: sayings.id,
  text: sayings.text,
  sourceBook: sayings.sourceBook,
  sourceDetail: sayings.sourceDetail,
  tags: sayings.tags,
};

export async function listApprovedSayings(): Promise<(PublicSaying & { tags: string[] })[]> {
  return db().select(publicColumns).from(sayings).where(eq(sayings.status, "approved")).orderBy(desc(sayings.approvedAt));
}

export async function getApprovedSaying(id: string): Promise<PublicSaying | undefined> {
  if (!isUuid(id)) return undefined;
  const [row] = await db()
    .select(publicColumns)
    .from(sayings)
    .where(and(eq(sayings.id, id), eq(sayings.status, "approved")))
    .limit(1);
  return row ? { id: row.id, text: row.text, sourceBook: row.sourceBook, sourceDetail: row.sourceDetail } : undefined;
}

/**
 * Keyword search over approved sayings. The list is small (hundreds, not
 * millions), so scoring in memory keeps Arabic normalisation exact and
 * avoids a search extension in the database.
 */
export function rankSayings<T extends PublicSaying & { tags: string[] }>(all: T[], query: string, limit = 5): T[] {
  const q = tokens(query);
  if (q.length === 0) return [];
  const scored = all
    .map((s) => {
      const haystack = new Set([...tokens(s.text), ...s.tags.flatMap((t) => tokens(t))]);
      const full = normalizeArabic(`${s.text} ${s.tags.join(" ")}`);
      let score = 0;
      for (const t of q) {
        if (haystack.has(t)) score += 2;
        else if (full.includes(t)) score += 1;
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.s);
}

export async function searchSayings(query: string, limit = 5): Promise<PublicSaying[]> {
  return rankSayings(await listApprovedSayings(), query, limit).map(({ id, text, sourceBook, sourceDetail }) => ({
    id,
    text,
    sourceBook,
    sourceDetail,
  }));
}

/** Same saying for everyone on a given local date; rotates through the approved list. */
export function pickForDate<T>(items: T[], localDate: string): T | undefined {
  if (items.length === 0) return undefined;
  const dayNumber = Math.floor(Date.parse(`${localDate}T00:00:00Z`) / 86_400_000);
  return items[((dayNumber % items.length) + items.length) % items.length];
}

export async function sayingOfTheDay(localDate: string): Promise<PublicSaying | undefined> {
  const all = await db()
    .select(publicColumns)
    .from(sayings)
    .where(eq(sayings.status, "approved"))
    .orderBy(sayings.createdAt, sayings.id);
  const s = pickForDate(all, localDate);
  return s && { id: s.id, text: s.text, sourceBook: s.sourceBook, sourceDetail: s.sourceDetail };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}
