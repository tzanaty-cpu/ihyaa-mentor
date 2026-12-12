/**
 * Evening review (محاسبة النفس) and weekly review prompts.
 *
 * DRAFT wording, to be replaced by the religious reviewer with phrasing
 * taken from Dr. Hassan's evening-review practice in his books. Keep each
 * set short: the evening review is meant to take about two minutes.
 */
export type ReviewQuestion = { id: string; prompt: string; hint?: string };

export const REVIEW_CONTENT_STATUS = "draft-pending-reviewer" as const;

export const eveningQuestions: ReviewQuestion[] = [
  { id: "grateful", prompt: "إيه النعمة اللي تحب تشكر ربنا عليها النهارده؟" },
  { id: "kept", prompt: "إيه اللي التزمت بيه النهارده من نواياك؟", hint: "ولو حاجة صغيرة" },
  { id: "slipped", prompt: "فين كان التقصير، من غير ما تقسى على نفسك؟" },
  { id: "tomorrow", prompt: "نية واحدة لبكرة؟" },
];

export const weeklyQuestions: ReviewQuestion[] = [
  { id: "week_light", prompt: "إيه أكتر لحظة حسيت فيها بقرب الأسبوع ده؟" },
  { id: "week_pattern", prompt: "إيه العادة اللي لاحظت إنها بتشدك لورا؟" },
  { id: "week_commitments", prompt: "التزاماتك من الجلسات: إيه اللي ثبت وإيه اللي محتاج يتعدل؟" },
  { id: "week_next", prompt: "خطوة واحدة للأسبوع الجاي؟" },
];
