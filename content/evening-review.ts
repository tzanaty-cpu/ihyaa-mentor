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
  { id: "grateful", prompt: "ما النعمة التي تحب أن تشكر الله عليها اليوم؟" },
  { id: "kept", prompt: "بماذا التزمتَ اليوم من نواياك؟", hint: "ولو شيئًا صغيرًا" },
  { id: "slipped", prompt: "أين كان التقصير، دون أن تقسو على نفسك؟" },
  { id: "tomorrow", prompt: "نية واحدة للغد؟" },
];

export const weeklyQuestions: ReviewQuestion[] = [
  { id: "week_light", prompt: "ما اللحظة التي شعرتَ فيها بالقرب أكثر هذا الأسبوع؟" },
  { id: "week_pattern", prompt: "ما العادة التي لاحظتَ أنها تشدّك إلى الوراء؟" },
  { id: "week_commitments", prompt: "التزاماتك من الجلسات: ما الذي ثبت، وما الذي يحتاج إلى تعديل؟" },
  { id: "week_next", prompt: "خطوة واحدة للأسبوع القادم؟" },
];
