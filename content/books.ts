/** The five source books (from the plan). Used for saying attributions and the About page. */
export const sourceBooks = [
  "وصيتي",
  "تفجير الطاقات الكامنة",
  "الإنسان والوجود",
  "مشاهدات في عالم الملك والملكوت",
  "أنوار الشريعة ومعارج الحقيقة",
] as const;

export type SourceBook = (typeof sourceBooks)[number];
