/**
 * Reads Dr. Hassan's own words out of content/mentor/references/sayings.md
 * (the mentor skill's verified list), for the saying-of-the-day table.
 * Quran verses, and lines the file marks as someone else's words (testimony,
 * a school motto, a transmitted du'a), are left out.
 */
export type ParsedSaying = { text: string; sourceBook: string; sourceDetail: string | null; section: string };

const BOOKS: Record<string, string> = {
  الوصية: "وصيتي لإخوتي وبناتي وأسرتي",
  السيرة: "دور الإصلاح في تنمية المجتمع المصري: رؤية شاهد على العصر",
  "تفجير الطاقات": "تفجير الطاقات الكامنة في الإنسان",
  مشاهدات: "مشاهدات في عالم الملك والملكوت",
  أنوار: "أنوار الشريعة ومعارج الحقيقة",
};

const NOT_HIS = /not Dr\.? Hassan|testimony|motto|du'a/i;

export function parseSayingsMd(md: string): ParsedSaying[] {
  const out: ParsedSaying[] = [];
  let section = "";
  for (const line of md.split("\n")) {
    const heading = /^##\s+\d+\.\s+(.+)$/.exec(line);
    if (heading) {
      section = heading[1]!.trim();
      continue;
    }
    if (/^##\s/.test(line)) {
      section = ""; // e.g. "Quran verses he cites": not his words
      continue;
    }
    if (!section || !line.startsWith("- ") || NOT_HIS.test(line)) continue;
    const quote = /«([^»]{8,})»/.exec(line);
    if (!quote) continue;
    const source = /\(([^()]*)\)\s*$/.exec(line.trim());
    const [head = "", ...detail] = (source?.[1] ?? "").split(/\s+—\s+/)[0]!.split("،").map((s) => s.trim());
    const book = Object.entries(BOOKS).find(([abbr]) => head === abbr || head.startsWith(`${abbr} `))?.[1];
    if (!book) continue;
    out.push({ text: quote[1]!.trim(), sourceBook: book, sourceDetail: detail.join("، ") || null, section });
  }
  return out;
}
