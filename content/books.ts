/**
 * Dr. Hassan's books, by the titles used for saying attributions, the
 * library (content/library/books.ts) and the About page.
 */
export const sourceBooks = [
  "وصيتي لإخوتي وبناتي وأسرتي",
  "تفجير الطاقات الكامنة في الإنسان",
  "الإنسان والوجود",
  "مشاهدات في عالم الملك والملكوت",
  "أنوار الشريعة ومعارج الحقيقة",
  "دور الإصلاح في تنمية المجتمع المصري: رؤية شاهد على العصر",
] as const;

export type SourceBook = (typeof sourceBooks)[number];
