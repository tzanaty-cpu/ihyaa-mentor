"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireReviewer } from "@/server/auth/session";
import { createSaying, resolveReport, setSayingStatus } from "@/server/services/reports";
import { proposeSayingFromPassage } from "@/server/services/library";

export type SayingFormState = { ok: boolean; message?: string };

export async function createSayingAction(_prev: SayingFormState, form: FormData): Promise<SayingFormState> {
  const reviewer = await requireReviewer();
  try {
    await createSaying(reviewer.id, {
      text: String(form.get("text") ?? ""),
      sourceBook: String(form.get("sourceBook") ?? ""),
      sourceDetail: String(form.get("sourceDetail") ?? "") || undefined,
      tags: String(form.get("tags") ?? "")
        .split(/[،,]/)
        .map((t) => t.trim())
        .filter(Boolean),
    });
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "النص من ٥ إلى ١٢٠٠ حرف، والكتاب مطلوب." };
    throw err;
  }
  revalidatePath("/console");
  return { ok: true, message: "أُضيف مسودةً. راجعه ثم اعتمده." };
}

export async function setSayingStatusAction(id: string, status: "draft" | "approved" | "retired") {
  const reviewer = await requireReviewer();
  await setSayingStatus(reviewer.id, z.uuid().parse(id), z.enum(["draft", "approved", "retired"]).parse(status));
  revalidatePath("/console");
}

export async function resolveReportAction(id: string, status: "reviewed" | "dismissed", note: string) {
  const reviewer = await requireReviewer();
  await resolveReport(reviewer.id, z.uuid().parse(id), z.enum(["reviewed", "dismissed"]).parse(status), note);
  revalidatePath("/console");
}

export type ProposeState = { ok: boolean; message?: string };

export async function proposeSayingAction(_prev: ProposeState, form: FormData): Promise<ProposeState> {
  const reviewer = await requireReviewer();
  try {
    const result = await proposeSayingFromPassage(reviewer.id, {
      passageId: String(form.get("passageId") ?? ""),
      text: String(form.get("text") ?? ""),
      tags: String(form.get("tags") ?? "")
        .split(/[،,]/)
        .map((t) => t.trim())
        .filter(Boolean),
    });
    if (!result.ok) {
      return {
        ok: false,
        message:
          result.reason === "not_found"
            ? "المقطع غير موجود."
            : "النص المقترح يجب أن يكون من هذا المقطع نفسه (يمكنك تصحيح أخطاء القراءة الآلية فقط).",
      };
    }
  } catch (err) {
    if (err instanceof z.ZodError) return { ok: false, message: "النص من ٥ إلى ١٢٠٠ حرف." };
    throw err;
  }
  revalidatePath("/console");
  return {
    ok: true,
    message: "أُضيف مسودةً في تبويب الأقوال. قارنه بالكتاب ثم اعتمده.",
  };
}
