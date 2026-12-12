/**
 * Arabic text normalisation for search: removes diacritics and tatweel and
 * folds letter variants that people type interchangeably.
 */
const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

export function normalizeArabic(input: string): string {
  return input
    .replace(DIACRITICS, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const STOPWORDS = new Set(
  ["في", "من", "علي", "الي", "عن", "ان", "او", "ما", "لا", "هو", "هي", "ده", "دي", "اللي", "مع", "كل", "يا", "و", "ثم"].map(
    normalizeArabic,
  ),
);

export function tokens(input: string): string[] {
  return normalizeArabic(input)
    .split(" ")
    .map((t) => (t.length > 3 && t.startsWith("ال") ? t.slice(2) : t))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}
