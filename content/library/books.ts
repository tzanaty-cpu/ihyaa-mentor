/**
 * The books in the library (private/books/raw/<slug>.pdf, never committed).
 *
 * Editable by a non-engineer:
 * - `pageOffset`: printed page = PDF page + offset, checked by eye on two scans per book
 *   (2026-12-12: أنوار PDF 60 → ص 56 and 300 → 296; the others at PDF 40 and 150).
 *   Leave null if unsure; passages then cite the PDF page.
 * - `exclude`: page ranges (PDF pages, inclusive) left out of the library,
 *   with the reason. The mentor skill rules out the alternative-medicine and
 *   energy-healing material (MENTOR.md, rule 4); this is where that is enforced.
 * - `sections`: chapter labels by PDF page, where OCR cannot read the headers.
 * - EXCLUDE_TERMS: any passage containing one of these is also left out,
 *   wherever it is. Each import writes private/books/import-report.md listing
 *   every page and passage left out, for review.
 */
export type BookManifest = {
  slug: string;
  title: string;
  /** Who wrote it, as the digest describes it; shown to the model with passages. */
  note?: string;
  pageOffset: number | null;
  exclude: { from: number; to: number; reason: string }[];
  /**
   * Section titles by starting PDF page, for books whose running headers OCR
   * cannot read reliably. When given, they replace chapter detection.
   */
  sections?: { from: number; title: string }[];
};

export const BOOKS: BookManifest[] = [
  {
    slug: "wasiyyati",
    title: "وصيتي لإخوتي وبناتي وأسرتي",
    pageOffset: null,
    exclude: [],
  },
  {
    slug: "anwar",
    title: "أنوار الشريعة ومعارج الحقيقة",
    pageOffset: -4,
    exclude: [
      { from: 1, to: 4, reason: "cover, title and copyright pages" },
      { from: 405, to: 420, reason: "index and back cover" },
    ],
  },
  {
    slug: "mushahadat",
    title: "مشاهدات في عالم الملك والملكوت",
    note: "presented by a disciple; introductions speak of him in the third person",
    pageOffset: -2,
    exclude: [
      { from: 1, to: 8, reason: "cover, title and copyright pages" },
      { from: 135, to: 158, reason: "«علاج الإنسان.. جسديا فقط أم جسد وروح؟!» and «العلاج بالبرانا»: alternative medicine and prana healing (books-digest: not for mentoring use)" },
    ],
    sections: [
      { from: 9, title: "مقدمة" },
      { from: 13, title: "لمحة روحية عن الولي التقي العارف بالله د. حسن عباس زكي" },
      { from: 23, title: "لمحة تاريخية" },
      { from: 51, title: "العولمة.. أين نحن منها؟" },
      { from: 65, title: "التقدم العلمي" },
      { from: 66, title: "العلمانية.. ما لنا وما علينا فيها" },
      { from: 81, title: "الإمام النورسي.. نموذج حديث" },
      { from: 95, title: "التحديات التي يواجهها العالم العربي والإسلامي" },
      { from: 121, title: "خريطة الاستثمارات في الأمة العربية" },
      { from: 159, title: "رؤية جديدة للوجود" },
      { from: 169, title: "سباحة في عالم التصوف" },
      { from: 197, title: "القرآن نور ورحمة وهداية" },
      { from: 209, title: "دعاء من الأعماق" },
      { from: 212, title: "الغلاف الخلفي" },
    ],
  },
  {
    slug: "tafjir",
    title: "تفجير الطاقات الكامنة في الإنسان",
    note: "written with Khadija Al-Nabarawi",
    pageOffset: -2,
    exclude: [
      { from: 1, to: 6, reason: "cover, title and copyright pages" },
      { from: 115, to: 148, reason: "chapter 5: a tour of alternative medicine (colours, pulse testing, energy healing)" },
      { from: 151, to: 156, reason: "table of contents and back cover" },
    ],
  },
  {
    slug: "insan",
    title: "الإنسان والوجود",
    pageOffset: -1,
    exclude: [
      { from: 100, to: 177, reason: "chapters 5–7: human energy systems, chakras, auras, prana, cosmic energy (books-digest: not for mentoring use)" },
      { from: 208, to: 214, reason: "table of contents" },
    ],
  },
];

/**
 * Terms that mark alternative-medicine or energy-healing material. Matched
 * after Arabic normalisation (no diacritics; أ/إ/آ → ا, ة → ه, ى → ي).
 */
export const EXCLUDE_TERMS: string[] = [
  "الطب البديل",
  "الطب الصيني",
  "الطب الشعبي",
  "العلاج بالطاقه",
  "العلاج بالبرانا",
  "البرانا",
  "البرانيك",
  "الشاكرا",
  "الشاكرات",
  // Not bare "شاكرا": it is also شاكراً, "grateful".
  "الهاله",
  "هالة الانسان",
  "الطاقه الحيويه",
  "الطاقه الكونيه",
  "الجسم الاثيري",
  "الجسم الاثري",
  "العلاج بالالوان",
  "العلاج بالذبذبات",
  "العلاج بالمغناطيس",
  "العلاج بالاعشاب",
  "التداوي بالاعشاب",
  "الابر الصينيه",
  "الوخز بالابر",
  "الريكي",
  "الماكروبيوتك",
  "الحجامه",
  "العلاج باللمس",
  "الشفاء بالطاقه",
  "البندول",
  "المعالج الروحي",
  "الطاقه الشفائيه",
];
