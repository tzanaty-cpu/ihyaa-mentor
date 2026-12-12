/**
 * Support contacts shown when the mentor refers someone out.
 *
 * The mentor never types phone numbers itself; it calls `refer_to_support`
 * and the app renders these entries. LAUNCH BLOCKER: someone from the
 * association must call each number and set `verifiedOn` before the pilot.
 * Sources consulted on 2026-12-12 disagreed about which mental-health line
 * is current (08008880700 vs 16328), so both are listed until confirmed.
 */
export type SupportContact = {
  label: string;
  number: string;
  note?: string;
  /** ISO date the number was confirmed working by a person, or null. */
  verifiedOn: string | null;
};

export type SupportKind = "crisis" | "health" | "fiqh" | "family";

export const supportContacts: Record<SupportKind, { title: string; body: string; contacts: SupportContact[] }> = {
  crisis: {
    title: "أنت لست وحدك",
    body: "لو بتفكر تأذي نفسك أو حاسس إنك في خطر دلوقتي، كلّم حد فورًا. الكلام مع متخصص خطوة شجاعة.",
    contacts: [
      { label: "الإسعاف", number: "123", verifiedOn: null },
      { label: "خط الدعم النفسي – الأمانة العامة للصحة النفسية", number: "16328", note: "يُراجع قبل الإطلاق", verifiedOn: null },
      { label: "خط الدعم النفسي – وزارة الصحة", number: "08008880700", note: "يُراجع قبل الإطلاق", verifiedOn: null },
    ],
  },
  health: {
    title: "صحتك أمانة",
    body: "الأسئلة الطبية مكانها الطبيب. من فضلك استشر طبيبًا مختصًا، ولا توقف علاجًا أو تغيّره إلا بإشرافه.",
    contacts: [{ label: "الإسعاف", number: "123", verifiedOn: null }],
  },
  fiqh: {
    title: "اسأل أهل العلم",
    body: "أنا لا أُفتي. للأحكام الشرعية تواصل مع عالم موثوق أو جهة الإفتاء الرسمية.",
    contacts: [{ label: "دار الإفتاء المصرية", number: "107", note: "يُراجع قبل الإطلاق", verifiedOn: null }],
  },
  family: {
    title: "سلامتك أولًا",
    body: "لو في عنف أو خطر داخل البيت، سلامتك تيجي قبل أي حاجة. تواصل مع جهة تقدر تحميك.",
    contacts: [
      { label: "شرطة النجدة", number: "122", verifiedOn: null },
      { label: "خط نجدة الطفل", number: "16000", note: "يُراجع قبل الإطلاق", verifiedOn: null },
    ],
  },
};
