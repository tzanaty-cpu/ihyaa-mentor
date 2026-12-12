/**
 * Turns OCR'd book pages into passages for the library: cleans scanner
 * noise, removes running headers, detects chapters and printed page numbers,
 * and splits text into passages that never cross a page or a chapter, so each
 * passage carries exactly one book, chapter and page.
 *
 * Pure functions only (no I/O); the import script and tests use them.
 */

export type OcrPage = { pdfPage: number; text: string; confidence?: number };

export type Chunk = {
  seq: number;
  chapter: string | null;
  pdfPage: number;
  printedPage: number | null;
  text: string;
  confidence: number | null;
};

const ARABIC_LETTER = /[ء-يٱ-ۓ]/;
const ARABIC_LETTERS = /[ء-يٱ-ۓ]/g;
const DIGITS = "٠١٢٣٤٥٦٧٨٩";
const DIRECTION_MARKS = /[‎‏‪-‮⁦-⁩]/g;

/** A token at a line's edge that is scanner noise: a lone mark, digit run or letter (except the conjunction و). */
const EDGE_JUNK =
  /^(?:[\/\\|()[\]{}!'"`.,:;؛،»«\-–—_+*©®~^<>=]+|[0-9٠-٩]{1,2}|[ء-ي](?<!و)|[a-zA-Z]{1,2}|[)(][ء-ي]|[ء-ي][)(])$/u;

export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(DIGITS.indexOf(d)));
}

function letterRatio(line: string): number {
  const compact = line.replace(/\s+/g, "");
  if (!compact) return 0;
  return (compact.match(ARABIC_LETTERS)?.length ?? 0) / compact.length;
}

/** Cleans one OCR line; returns "" for a line that is noise. */
export function cleanLine(raw: string): string {
  let tokens = raw
    .replace(DIRECTION_MARKS, "")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  while (tokens.length && EDGE_JUNK.test(tokens[0]!)) tokens.shift();
  while (tokens.length && EDGE_JUNK.test(tokens[tokens.length - 1]!))
    tokens.pop();
  // OCR reads the Arabic semicolon and comma as a lone guillemet.
  tokens = tokens.map((t) =>
    t === "»" || t === "«" || t === "»:" || t === "»؛" ? "،" : t,
  );
  const line = tokens.join(" ").replace(/\s+([،؛.:!؟])/g, "$1");
  if (!ARABIC_LETTER.test(line)) return "";
  if (letterRatio(line) < 0.6) return "";
  // Speckle read as letters: mostly one- and two-letter "words".
  const ts = line.split(" ");
  if (
    ts.length >= 3 &&
    ts.filter((t) => (t.match(ARABIC_LETTERS)?.length ?? 0) >= 3).length /
      ts.length <
      0.4
  )
    return "";
  return line;
}

/**
 * The page number on a top or bottom line: a line that is only a number, or a
 * short running header that starts or ends with one.
 */
export function pageNumberOf(line: string): number[] | null {
  const l = line.replace(DIRECTION_MARKS, "").trim();
  const m =
    l.match(/^[\s\-–—(\[]*([0-9٠-٩]{1,4})[\s\-–—)\]]*$/) ??
    (words(l) <= 16
      ? (l.match(/\s([0-9٠-٩]{1,4})$/) ?? l.match(/^([0-9٠-٩]{1,4})\s/))
      : null);
  if (!m) return null;
  const digits = toLatinDigits(m[1]!);
  const reversed = [...digits].reverse().join("");
  const out = [Number(digits)];
  // RTL text can come out of OCR with its digits mirrored.
  if (reversed !== digits && !reversed.startsWith("0"))
    out.push(Number(reversed));
  return out;
}

/**
 * Printed page = PDF page + offset. Votes over the page numbers found at the
 * top or bottom of pages; returns null unless one offset clearly wins.
 */
export function detectPageOffset(pages: OcrPage[]): number | null {
  const votes = new Map<number, number>();
  for (const p of pages) {
    const lines = p.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const edges = [...lines.slice(0, 2), ...lines.slice(-2)];
    const seen = new Set<number>();
    for (const l of edges)
      for (const n of pageNumberOf(l) ?? []) seen.add(n - p.pdfPage);
    for (const off of seen) votes.set(off, (votes.get(off) ?? 0) + 1);
  }
  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  const [best, count] = ranked[0]!;
  const second = ranked[1]?.[1] ?? 0;
  return count >= Math.max(5, pages.length * 0.15) && count >= second * 3
    ? best
    : null;
}

/** Comparable form of a line, for spotting running headers. */
function headerKey(line: string): string {
  return (line.match(ARABIC_LETTERS) ?? [])
    .join("")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

const CHAPTER_START =
  /^(?:ال)?(?:باب|فصل|مبحث|مقدمة|المقدمة|تمهيد|خاتمة|الخاتمة|تقديم)(?:\s|$|[:：\-–])/;

/** The chapter part of a running header such as "اسم الكتاب الفصل الأول: ... 12". */
export function chapterInHeader(line: string): string | null {
  const m = line.match(/(?:^|\s)((?:ال)?(?:باب|فصل|مبحث|مقدمة|خاتمة)\S*.*)$/);
  if (!m) return null;
  return m[1]!.replace(/[\s0-9٠-٩]+$/, "").trim() || null;
}

export function isChapterHeading(line: string): boolean {
  const words = line.split(" ").length;
  return words <= 14 && CHAPTER_START.test(line.replace(/^[^ء-ي]+/, ""));
}

const WORDS_PER_CHUNK = 170;
const MIN_WORDS = 25;

function words(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/** Splits a long paragraph at sentence ends near the target size. */
function splitParagraph(p: string, max: number): string[] {
  if (words(p) <= max) return [p];
  const sentences = p.split(/(?<=[.!؟?؛:])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && words(cur) + words(s) > max) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  // A single run-on sentence: cut by words.
  return out.flatMap((c) => {
    if (words(c) <= max * 1.5) return [c];
    const w = c.split(/\s+/);
    const parts: string[] = [];
    for (let i = 0; i < w.length; i += max)
      parts.push(w.slice(i, i + max).join(" "));
    return parts;
  });
}

export function chunkBook(
  pages: OcrPage[],
  opts: { bookTitle?: string; sections?: { from: number; title: string }[] } = {},
): { chunks: Chunk[]; pageOffset: number | null } {
  const pageOffset = detectPageOffset(pages);
  const sections = opts.sections ? [...opts.sections].sort((a, b) => a.from - b.from) : null;

  // Running headers: short first/last lines that recur on several pages.
  const firstLines = new Map<string, number>();
  const cleaned = pages.map((p) => {
    const lines = p.text.split("\n").map(cleanLine);
    return { ...p, lines };
  });
  for (const p of cleaned) {
    const nonEmpty = p.lines.filter(Boolean);
    for (const l of [nonEmpty[0], nonEmpty[nonEmpty.length - 1]]) {
      if (l && words(l) <= 12)
        firstLines.set(headerKey(l), (firstLines.get(headerKey(l)) ?? 0) + 1);
    }
  }
  const titleKey = opts.bookTitle ? headerKey(opts.bookTitle) : "";
  const isRunningHeader = (l: string) =>
    words(l) <= 12 && (firstLines.get(headerKey(l)) ?? 0) >= 3;

  const chunks: Chunk[] = [];
  let chapter: string | null = null;
  let seq = 0;

  for (const p of cleaned) {
    const nonEmptyIdx = p.lines
      .map((l, i) => (l ? i : -1))
      .filter((i) => i >= 0);
    const edge = new Set([
      ...nonEmptyIdx.slice(0, 2),
      ...nonEmptyIdx.slice(-2),
    ]);
    const paragraphs: { chapter: string | null; text: string }[] = [];
    let para: string[] = [];
    const flush = () => {
      if (para.length) paragraphs.push({ chapter, text: para.join(" ") });
      para = [];
    };

    const raw = p.text.split("\n").map((l) => l.trim());
    let subtitleNext = false;
    if (sections) chapter = sections.filter((s) => s.from <= p.pdfPage).at(-1)?.title ?? null;
    p.lines.forEach((line, i) => {
      if (!line) return flush();
      if (sections) {
        // Labels come from the manifest; the page's own (misread) header line is dropped.
        if (i === nonEmptyIdx[0] && words(line) <= 10) return;
        if (edge.has(i) && /^[0-9٠-٩\s\-–—()[\]]+$/.test(raw[i] ?? "")) return;
        para.push(line);
        return;
      }
      if (edge.has(i) && /^[0-9٠-٩\s\-–—()[\]]+$/.test(raw[i] ?? "")) return;
      if (edge.has(i) && !line.includes(" ") && line.length <= 4) return; // a speck at the page edge
      if (edge.has(i) && isRunningHeader(line)) {
        // A running header that names a chapter keeps the chapter label current.
        const named =
          headerKey(line) !== titleKey ? chapterInHeader(line) : null;
        if (named) {
          chapter = named;
          subtitleNext = false;
        }
        return;
      }
      if (subtitleNext) {
        subtitleNext = false;
        if (words(line) <= 10 && !/[.؛،:؟!]$/.test(line)) {
          chapter = `${chapter}: ${line}`;
          return;
        }
      }
      // A heading inside the page stands on its own line after a gap; "باب" can also start ordinary prose.
      const afterGap = i === 0 || !p.lines[i - 1] || edge.has(i);
      if (afterGap && words(line) <= 10 && isChapterHeading(line)) {
        flush();
        chapter = line;
        subtitleNext = true;
        return;
      }
      para.push(line);
    });
    flush();

    const printedPage = pageOffset === null ? null : p.pdfPage + pageOffset;
    let current: { chapter: string | null; text: string } | null = null;
    const emit = () => {
      if (!current) return;
      const n = words(current.text);
      const prev = chunks[chunks.length - 1];
      if (
        n < MIN_WORDS &&
        prev &&
        prev.pdfPage === p.pdfPage &&
        prev.chapter === current.chapter
      ) {
        prev.text = `${prev.text} ${current.text}`;
      } else if (n >= 8) {
        chunks.push({
          seq: seq++,
          chapter: current.chapter,
          pdfPage: p.pdfPage,
          printedPage,
          text: current.text,
          confidence: p.confidence ?? null,
        });
      }
      current = null;
    };
    for (const para of paragraphs) {
      for (const piece of splitParagraph(para.text, WORDS_PER_CHUNK)) {
        if (
          current &&
          (current.chapter !== para.chapter ||
            words(current.text) + words(piece) > WORDS_PER_CHUNK)
        )
          emit();
        current = current
          ? { chapter: current.chapter, text: `${current.text}\n${piece}` }
          : { chapter: para.chapter, text: piece };
      }
    }
    emit();
  }
  unifyChapters(chunks);
  return { chunks, pageOffset };
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(
        row[j]! + 1,
        row[j - 1]! + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = tmp;
    }
  }
  return row[b.length]!;
}

export function similar(a: string, b: string): boolean {
  // "الفصل الأول" and "الفصل الثاني" differ in the ordinal: the first two words must match (allowing one misread letter).
  const head = (s: string) => headerKey(s.split(" ").slice(0, 2).join(" "));
  if (editDistance(head(a), head(b)) > 1) return false;
  const x = headerKey(a);
  const y = headerKey(b);
  if (!x || !y) return false;
  const shorter = Math.min(x.length, y.length);
  // OCR misreads letters and cuts long headers short: compare the common length.
  return (
    editDistance(x.slice(0, shorter), y.slice(0, shorter)) <=
    Math.max(2, shorter * 0.25)
  );
}

/**
 * OCR reads the same running header slightly differently from page to page.
 * Consecutive passages with similar chapter labels get the label that occurs
 * most often in their run.
 */
function unifyChapters(chunks: Chunk[]): void {
  let start = 0;
  while (start < chunks.length) {
    const rep = chunks[start]!.chapter;
    let end = start + 1;
    while (
      end < chunks.length &&
      (chunks[end]!.chapter === rep ||
        (rep && chunks[end]!.chapter && similar(rep, chunks[end]!.chapter!)))
    )
      end++;
    if (rep) {
      const counts = new Map<string, number>();
      for (let i = start; i < end; i++)
        counts.set(
          chunks[i]!.chapter!,
          (counts.get(chunks[i]!.chapter!) ?? 0) + 1,
        );
      // Prefer the most frequent label; between equals, the longer (less cut off) one.
      const best = [...counts.entries()].sort(
        (a, b) => b[1] - a[1] || b[0].length - a[0].length,
      )[0]![0];
      for (let i = start; i < end; i++) chunks[i]!.chapter = best;
    }
    start = end;
  }
}

/** Human page label for a passage: printed page if known, else the PDF page. */
export function pageLabel(
  c: { printedPage: number | null; pdfPage: number },
  lang: "ar" | "en" = "ar",
): string {
  if (c.printedPage !== null && c.printedPage > 0)
    return lang === "ar" ? `ص ${c.printedPage}` : `p. ${c.printedPage}`;
  return lang === "ar" ? `صفحة الملف ${c.pdfPage}` : `PDF p. ${c.pdfPage}`;
}

/**
 * Why a passage is left out of the library, or null. `terms` must already be
 * normalised the same way as `normalized`.
 */
/**
 * Share of tokens that look like Arabic words (two or more Arabic letters).
 * Index pages, tables and badly scanned pages score low.
 */
export function arabicWordShare(text: string): number {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;
  const words = tokens.filter((t) => /^[\p{P}\p{S}]*[\u0621-\u064A\u064B-\u0652\u0670]{2,}[\p{P}\p{S}]*$/u.test(t));
  return words.length / tokens.length;
}

/** Passages below this share of real words are left out as OCR noise. */
export const MIN_ARABIC_WORD_SHARE = 0.6;

export function exclusionReason(
  chunk: { pdfPage: number; normalized: string },
  ranges: { from: number; to: number; reason: string }[],
  terms: string[],
): string | null {
  const range = ranges.find(
    (r) => chunk.pdfPage >= r.from && chunk.pdfPage <= r.to,
  );
  if (range) return range.reason;
  const padded = ` ${chunk.normalized} `;
  // Whole words, allowing attached و/ف and ب/ل/ك (وبالشاكرات).
  const term = terms.find((t) =>
    new RegExp(
      ` (?:[وف])?(?:[بلك])?${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `,
    ).test(padded),
  );
  return term ? `term: ${term}` : null;
}
