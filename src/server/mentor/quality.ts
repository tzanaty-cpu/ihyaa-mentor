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

export type Flag = { kind: "multi_question" | "unverified_quote" | "impersonation"; detail: string };

export function checkTurn(text: string, corpusLetters: string): Flag[] {
  const flags: Flag[] = [];
  const q = countQuestions(text);
  if (q > 1) flags.push({ kind: "multi_question", detail: `${q} questions` });
  for (const quote of extractQuotes(text)) {
    if (!isVerifiedQuote(quote.text, corpusLetters)) flags.push({ kind: "unverified_quote", detail: `${quote.kind}: ${quote.text.slice(0, 200)}` });
  }
  if (impersonates(text)) flags.push({ kind: "impersonation", detail: "first-person claim to be Dr. Hassan" });
  return flags;
}
