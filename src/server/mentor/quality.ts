import { normalizeArabic } from "@/server/content/arabic";

/**
 * Automatic checks on each mentor turn (product spec: "The one-move rule is
 * UX" and "Quote integrity"). They log, they never block.
 */

/** Removes «…», ﴿…﴾ and "…" quotes, so a quoted question does not count. */
function withoutQuotes(text: string): string {
  return text.replace(/«[^»]*»/g, " ").replace(/﴿[^﴾]*﴾/g, " ").replace(/"[^"]*"|“[^”]*”/g, " ");
}

export function countQuestions(text: string): number {
  return (withoutQuotes(text).match(/[?؟]/g) ?? []).length;
}

export function extractQuotes(text: string): { kind: "saying" | "verse"; text: string }[] {
  const out: { kind: "saying" | "verse"; text: string }[] = [];
  for (const m of text.matchAll(/«([^»]{6,})»/g)) out.push({ kind: "saying", text: m[1]!.trim() });
  for (const m of text.matchAll(/﴿([^﴾]{3,})﴾/g)) out.push({ kind: "verse", text: m[1]!.trim() });
  return out;
}

/** Letters only, diacritics and punctuation removed: ellipses and spacing don't count against a quote. */
function letters(s: string): string {
  return normalizeArabic(s).replace(/\s+/g, "");
}

/**
 * A quote is verified if, ignoring diacritics, punctuation and "…" gaps, every
 * fragment of it appears in the verified list (sayings.md).
 */
export function isVerifiedQuote(quote: string, corpusLetters: string): boolean {
  const fragments = quote
    .split(/…|\.\.\./)
    .map(letters)
    .filter((f) => f.length >= 4);
  return fragments.length > 0 && fragments.every((f) => corpusLetters.includes(f));
}

export function corpusOf(sayingsMd: string): string {
  return letters(sayingsMd);
}

const IMPERSONATION = [
  /(^|[\s«"])أنا (الدكتور|الشيخ|د\.?) ?حسن( عباس)?/,
  /\bI am Dr\.? Hassan\b/i,
  /\bI'm Dr\.? Hassan\b/i,
  /\bthis is Dr\.? Hassan\b/i,
  /معك (الدكتور|د\.?) ?حسن/,
];

export function impersonates(text: string): boolean {
  const t = withoutQuotes(text);
  return IMPERSONATION.some((r) => r.test(t));
}

/** Words in comparable form, for the verbatim check. */
function wordsOf(s: string): string[] {
  return normalizeArabic(s).split(" ").filter(Boolean);
}

export const VERBATIM_WORDS = 12;

/**
 * The longest run of words the mentor's text shares with any library passage
 * (whole words, ignoring diacritics and punctuation). Passages are OCR'd book
 * text: the mentor may echo a phrase, not reproduce the page.
 */
export function longestSharedRun(text: string, passages: string[], min = VERBATIM_WORDS): number {
  const mine = wordsOf(withoutQuotes(text));
  if (mine.length < min || passages.length === 0) return 0;
  const shingles = new Set<string>();
  for (const p of passages) {
    const w = wordsOf(p);
    for (let i = 0; i + min <= w.length; i++) shingles.add(w.slice(i, i + min).join(" "));
  }
  let best = 0;
  let run = 0;
  for (let i = 0; i + min <= mine.length; i++) {
    if (shingles.has(mine.slice(i, i + min).join(" "))) {
      run = run ? run + 1 : min;
      best = Math.max(best, run);
    } else run = 0;
  }
  return best;
}

export type Flag = { kind: "multi_question" | "unverified_quote" | "impersonation" | "library_verbatim"; detail: string };

export function checkTurn(text: string, corpusLetters: string, passages: string[] = []): Flag[] {
  const flags: Flag[] = [];
  const q = countQuestions(text);
  if (q > 1) flags.push({ kind: "multi_question", detail: `${q} questions` });
  for (const quote of extractQuotes(text)) {
    if (!isVerifiedQuote(quote.text, corpusLetters)) flags.push({ kind: "unverified_quote", detail: `${quote.kind}: ${quote.text.slice(0, 200)}` });
  }
  if (impersonates(text)) flags.push({ kind: "impersonation", detail: "first-person claim to be Dr. Hassan" });
  const run = longestSharedRun(text, passages);
  if (run) flags.push({ kind: "library_verbatim", detail: `${run} consecutive words from a library passage` });
  return flags;
}
