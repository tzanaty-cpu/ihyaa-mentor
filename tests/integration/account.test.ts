import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, createUser } from "../helpers/db";
import { runTurn, startConversation } from "@/server/mentor/engine";
import { createReport, listReports } from "@/server/services/reports";
import { deleteAccount, exportAccount } from "@/server/services/account";
import { createReminder } from "@/server/reminders/service";
import * as s from "@/server/db/schema";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => (t = await createTestDb()));
afterEach(() => t.close());

async function sessionWithClose() {
  const user = await createUser(t.db);
  const conv = await startConversation(user.id);
  for (const text of ["السلام عليكم", "يلا نختم"]) await runTurn({ user, conversationId: conv, text, emit: () => {} });
  return { user, conv };
}

describe("reports", () => {
  it("lets a student report an answer and the reviewer read it", async () => {
    const { user } = await sessionWithClose();
    const [assistant] = await t.db.select().from(s.messages).where((await import("drizzle-orm")).eq(s.messages.kind, "assistant")).limit(1);
    await createReport(user.id, { messageId: assistant!.id, reason: "tone", note: "حاسس الرد ناشف" });
    const [r] = await listReports();
    expect(r).toMatchObject({ reason: "tone", note: "حاسس الرد ناشف" });
    expect(JSON.stringify(r)).toContain("سمعتك");
  });

  it("does not let a student report someone else's message", async () => {
    await sessionWithClose();
    const stranger = await createUser(t.db);
    const [m] = await t.db.select().from(s.messages).limit(1);
    await expect(createReport(stranger.id, { messageId: m!.id, reason: "other" })).rejects.toThrow();
  });
});

describe("export and delete", () => {
  it("exports everything decrypted, then deletes every row the person owns", async () => {
    const { user } = await sessionWithClose();
    await createReminder(user.id, "Africa/Cairo", { kind: "evening_review", label: "محاسبة", timeOfDay: "21:00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] });
    const bystander = await sessionWithClose();

    const data = (await exportAccount(user)) as { sessionCards: unknown[]; conversations: unknown[]; reminders: unknown[] };
    expect(data.sessionCards).toHaveLength(1);
    expect(data.reminders).toHaveLength(1);
    expect(JSON.stringify(data)).toContain("سمعتك");

    await deleteAccount(user.id);
    for (const table of [s.users, s.conversations, s.messages, s.sessionCards, s.commitments, s.reminders, s.authSessions]) {
      const rows = (await t.db.select().from(table)) as { userId?: string; id?: string }[];
      expect(rows.some((r) => (r.userId ?? r.id) === user.id)).toBe(false);
    }
    expect((await t.db.select().from(s.sessionCards)).length).toBe(1); // the bystander's card survives
    expect(bystander.user.id).toBeTruthy();
  });
});
