import { normalizeArabic } from "@/server/content/arabic";

/**
 * Search terms for the library, used both to index passages and to query
 * them, so both sides are reduced the same way: Arabic normalisation, a light
 * prefix stem (و/ف + ب/ل/ك + ال), and common function words removed.
 * Matching also uses prefix search (term:*), which covers most suffixes.
 */
// prettier-ignore
const STOP_WORDS = [
  // Function words (MSA)
  "في", "من", "على", "علي", "الى", "إلى", "عن", "ان", "أن", "إن", "او", "أو", "ما", "لا", "هو", "هي", "مع", "كل", "ثم", "قد",
  "لقد", "هذا", "هذه", "ذلك", "تلك", "الذي", "التي", "الذين", "كان", "كانت", "يكون", "به", "بها", "له", "لها", "لهم", "عند",
  "حتى", "اذا", "إذا", "اذ", "لم", "لن", "بل", "غير", "بين", "كما", "فقد", "ولا", "وما", "ايضا", "أيضا", "فان", "وان", "انه",
  "انها", "قال", "يا", "أي", "اي", "منه", "منها", "فيه", "فيها", "عليه", "عليها", "وهو", "وهي", "هم", "هن", "نحن", "انا", "أنا",
  "انت", "أنت", "بلا", "مثل", "كيف", "لماذا", "متى", "هل", "لكن", "لكني", "اني", "إني", "انني", "إنني", "وانا", "وأنا", "صار",
  "شيء", "شئ", "جدا", "كثير", "دائما", "احيانا", "أحيانا", "اوقات", "أوقات",
  // A student's framing words, which say nothing about the topic
  "اريد", "أريد", "اعرف", "أعرف", "اشعر", "أشعر", "احس", "أحس", "عندي", "نفسي", "ممكن", "اتعلم", "أتعلم",
  // Egyptian colloquial
  "عايز", "عاوز", "عايزه", "ازاي", "إزاي", "ليه", "ايه", "إيه", "مش", "كده", "بقى", "اللي", "ده", "دي", "دا", "يعني", "اوي",
  "حاجة", "حاجه", "بس", "عشان", "علشان", "حاسس", "دايما", "كتير", "حد", "حتي", "زي", "بقيت",
];
const STOP = new Set(STOP_WORDS.map(normalizeArabic));

const ALLAH = new Set(["الله", "لله", "والله", "بالله", "فالله", "تالله"]);

export function stem(word: string): string {
  if (ALLAH.has(word)) return "الله";
  const m = /^(?:[وف])?(?:[بلك])?ال(.{2,})$/.exec(word);
  return m ? m[1]! : word;
}

export function libraryTerms(text: string, max = 40): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const w of normalizeArabic(text).split(" ")) {
    if (!w || STOP.has(w)) continue;
    const t = stem(w);
    if (t.length < 3 || STOP.has(t) || /^\d+$/.test(t) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Index form: every stemmed word, in order, repeats kept (ranking counts them). */
export function indexText(text: string): string {
  return normalizeArabic(text)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map(stem)
    .filter((t) => t.length >= 2)
    .join(" ");
}

const SUFFIX_2 = /(?:ني|ها|هم|هن|كم|نا|ات|ون|ين)$/;
const SUFFIX_1 = /[هكي]$/;

/**
 * Query-side variants of one term, for Arabic's attached prefixes and
 * suffixes: "اصبر" also tries "صبر", "قلبي" tries "قلب", "صلاتي" tries
 * "صلاه". Each variant is searched as a prefix ("اصاب" finds "اصابه") and
 * weighed by its own rarity, so a variant that turns a word into a common
 * one ("توكل" → "وكل") counts for little.
 */
export function variants(term: string): string[] {
  const out = new Set([term]);
  const noPrefix = term.length >= 4 && /^[اينت]/.test(term) ? term.slice(1) : null;
  for (const t of [term, noPrefix]) {
    if (!t) continue;
    out.add(t);
    const bare = t.length >= 5 && SUFFIX_2.test(t) ? t.replace(SUFFIX_2, "") : t.length >= 4 && SUFFIX_1.test(t) ? t.slice(0, -1) : null;
    if (bare) {
      out.add(bare);
      // ة becomes ت before a suffix: صلاتي → صلاه (normalised صلاة).
      if (bare.endsWith("ت")) out.add(`${bare.slice(0, -1)}ه`);
    }
  }
  return [...out].filter((v) => v.length >= 3);
}
