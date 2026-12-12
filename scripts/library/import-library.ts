/**
 * Imports the OCR'd books into the library tables.
 *
 *   python3 -I scripts/library/ocr-books.py    # once: PDFs → private/books/ocr/
 *   npm run library:import                     # OCR text → library_passages
 *
 * Splits each book into passages by chapter and page, leaves out the pages
 * and passages content/library/books.ts excludes (alternative medicine,
 * energy healing), and writes private/books/import-report.md listing every
 * exclusion for review. Safe to run again: passages keep their ids when their
 * position is unchanged, and stale ones are removed.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { BOOKS, EXCLUDE_TERMS } from "../../content/library/books";
import { normalizeArabic } from "../../src/server/content/arabic";
import { indexText } from "../../src/server/library/terms";
import {
  arabicWordShare,
  chunkBook,
  exclusionReason,
  MIN_ARABIC_WORD_SHARE,
  pageLabel,
  type OcrPage,
} from "../../src/lib/library-text";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const root = path.resolve(import.meta.dirname, "../../private/books");
const only = process.argv.slice(2);
const terms = EXCLUDE_TERMS.map(normalizeArabic);

const sql = postgres(url, { max: 1 });
const report: string[] = [
  "# Library import report",
  "",
  `Run ${new Date().toISOString()}. Private: contains book text. Do not share or commit.`,
  "",
];

for (const book of BOOKS) {
  if (only.length && !only.includes(book.slug)) continue;
  const pdf = path.join(root, "raw", `${book.slug}.pdf`);
  const dir = path.join(root, "ocr", book.slug);
  if (!existsSync(pdf) || !existsSync(dir)) {
    console.warn(`${book.slug}: no PDF or OCR output, skipped`);
    continue;
  }
  const pages: OcrPage[] = readdirSync(dir)
    .filter((f) => f.endsWith(".txt"))
    .sort()
    .map((f) => {
      const meta = path.join(dir, f.replace(".txt", ".json"));
      const conf = existsSync(meta)
        ? (JSON.parse(readFileSync(meta, "utf8")) as { conf: number }).conf
        : undefined;
      return {
        pdfPage: Number(f.slice(0, 4)),
        text: readFileSync(path.join(dir, f), "utf8"),
        confidence: conf,
      };
    });
  const pdfPages = Number(
    /Pages:\s+(\d+)/.exec(
      execFileSync("pdfinfo", [pdf], { encoding: "utf8" }),
    )?.[1] ?? pages.length,
  );
  if (pages.length < pdfPages)
    console.warn(
      `${book.slug}: OCR has ${pages.length} of ${pdfPages} pages; importing those`,
    );
  const { chunks, pageOffset: detected } = chunkBook(pages, {
    bookTitle: book.title,
  });
  const offset = book.pageOffset ?? detected;

  const kept: typeof chunks = [];
  const excluded: { page: number; reason: string; start: string }[] = [];
  for (const c of chunks) {
    const normalized = normalizeArabic(`${c.chapter ?? ""} ${c.text}`);
    const share = arabicWordShare(c.text);
    const reason =
      exclusionReason({ pdfPage: c.pdfPage, normalized }, book.exclude, terms) ??
      (share < MIN_ARABIC_WORD_SHARE ? `OCR noise (${Math.round(share * 100)}% words)` : null);
    if (reason)
      excluded.push({
        page: c.pdfPage,
        reason,
        start: c.text.slice(0, 90).replace(/\n/g, " "),
      });
    else
      kept.push({
        ...c,
        printedPage: offset === null ? null : c.pdfPage + offset,
      });
  }

  const sha = createHash("sha256").update(readFileSync(pdf)).digest("hex");
  await sql.begin(async (tx) => {
    await tx`insert into library_books (slug, title, pdf_sha256, pages, page_offset, imported_at)
             values (${book.slug}, ${book.title}, ${sha}, ${pdfPages}, ${offset}, now())
             on conflict (slug) do update set title = excluded.title, pdf_sha256 = excluded.pdf_sha256,
               pages = excluded.pages, page_offset = excluded.page_offset, imported_at = now()`;
    const seqs = kept.map((c) => c.seq);
    await tx`delete from library_passages where book_slug = ${book.slug} and not (seq = any(${seqs}))`;
    for (const c of kept) {
      const searchText = indexText(`${c.chapter ?? ""} ${c.text}`);
      const conf = c.confidence === null ? null : Math.round(c.confidence);
      await tx`insert into library_passages (book_slug, seq, chapter, pdf_page, printed_page, text, search_text, ocr_confidence)
               values (${book.slug}, ${c.seq}, ${c.chapter}, ${c.pdfPage}, ${c.printedPage}, ${c.text}, ${searchText}, ${conf})
               on conflict (book_slug, seq) do update set chapter = excluded.chapter, pdf_page = excluded.pdf_page,
                 printed_page = excluded.printed_page, text = excluded.text, search_text = excluded.search_text,
                 ocr_confidence = excluded.ocr_confidence`;
    }
  });

  const chapters = [...new Set(kept.map((c) => c.chapter ?? "(no chapter)"))];
  report.push(
    `## ${book.title} (${book.slug})`,
    "",
    `- PDF pages: ${pdfPages}; OCR pages: ${pages.length}; passages kept: ${kept.length}; left out: ${excluded.length}`,
    `- Page offset: ${offset ?? "unknown (passages cite the PDF page)"}${book.pageOffset === null && detected !== null ? " (detected)" : ""}`,
    `- Mean OCR confidence: ${Math.round(pages.reduce((a, p) => a + (p.confidence ?? 0), 0) / Math.max(1, pages.length))}`,
    "",
    "### Chapters",
    "",
    ...chapters.map((c) => `- ${c}`),
    "",
    "### Left out",
    "",
    ...(excluded.length
      ? excluded.map(
          (e) =>
            `- ${pageLabel({ printedPage: null, pdfPage: e.page })} — ${e.reason} — ${e.start}…`,
        )
      : ["(none)"]),
    "",
  );
  console.warn(
    `${book.slug}: ${kept.length} passages, ${excluded.length} left out, offset ${offset ?? "unknown"}`,
  );
}

writeFileSync(path.join(root, "import-report.md"), report.join("\n"));
await sql.end();
