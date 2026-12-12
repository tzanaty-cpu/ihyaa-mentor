import { cookies } from "next/headers";
import { z } from "zod";
import type { StreamEvent } from "@/lib/mentor-view";
import { SESSION_COOKIE } from "@/server/auth/constants";
import { userForSessionToken } from "@/server/auth/session";
import { isUuid } from "@/server/content/sayings";
import { logger } from "@/server/logger";
import { MAX_USER_MESSAGE_CHARS, runTurn } from "@/server/mentor/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.union([
  z.object({ text: z.string().trim().min(1).max(MAX_USER_MESSAGE_CHARS) }),
  z.object({ start: z.literal(true) }),
  z.object({ control: z.enum(["end", "other"]) }),
]);

/** Sends one message (or `{start:true}` to have the mentor open the session) and streams the mentor's reply as newline-delimited JSON events. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await userForSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user || !user.onboardedAt) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (event: StreamEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false; // client went away; the turn still finishes and is saved
        }
      };
      try {
        const body = parsed.data;
        const result = await runTurn(
          "start" in body
            ? { user, conversationId: id, start: true, emit }
            : "control" in body
              ? { user, conversationId: id, control: body.control, emit }
              : { user, conversationId: id, text: body.text, emit },
        );
        if (!result.ok && ["not_found", "closed", "locked", "invalid"].includes(result.code)) {
          emit({ type: "error", code: result.code === "locked" ? "busy" : "error" });
        }
      } catch (err) {
        logger.error({ event: "chat.turn_failed", err: (err as Error).name }, "turn failed");
        emit({ type: "error", code: "error" });
      } finally {
        if (open) controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
