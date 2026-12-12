import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, createUser } from "../helpers/db";
import { createReminder, listReminders, sendDueReminders, deleteReminder } from "@/server/reminders/service";
import { saveSubscription, type Sender } from "@/server/reminders/push";
import { pushSubscriptions, reminders } from "@/server/db/schema";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => (t = await createTestDb()));
afterEach(() => t.close());

const sub = { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } };
const input = { kind: "commitment", label: "أذكار الصباح", timeOfDay: "06:15", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] };

function recorder(status = 201) {
  const sent: string[] = [];
  // Like web-push: resolves on 2xx, throws an error carrying statusCode otherwise.
  const sender: Sender = async (_s, payload) => {
    if (status >= 300) throw Object.assign(new Error("push failed"), { statusCode: status });
    sent.push(payload);
    return { statusCode: status };
  };
  return { sent, sender };
}

describe("reminders", () => {
  it("schedules in Cairo time and stores the label encrypted", async () => {
    const user = await createUser(t.db);
    // 2026-12-12 10:00 Cairo (UTC+2) → next 06:15 Cairo is 2026-12-13 04:15Z.
    await createReminder(user.id, "Africa/Cairo", input, new Date("2026-12-12T08:00:00Z"));
    const [row] = await t.db.select().from(reminders);
    expect(row!.nextRunAt.toISOString()).toBe("2026-12-13T04:15:00.000Z");
    expect(row!.labelEnc).not.toContain("أذكار");
    expect((await listReminders(user.id))[0]!.label).toBe("أذكار الصباح");
  });

  it("sends a due reminder exactly once and reschedules it", async () => {
    const user = await createUser(t.db);
    await saveSubscription(user.id, sub);
    await createReminder(user.id, "Africa/Cairo", input, new Date("2026-12-12T08:00:00Z"));
    const due = new Date("2026-12-13T04:16:00Z");
    const { sent, sender } = recorder();

    const [a, b] = await Promise.all([sendDueReminders(due, sender), sendDueReminders(due, sender)]);
    expect(a.sent + b.sent).toBe(1);
    expect(JSON.parse(sent[0]!)).toMatchObject({ body: "أذكار الصباح", url: "/home" });
    const [row] = await t.db.select().from(reminders);
    expect(row!.nextRunAt.toISOString()).toBe("2026-12-14T04:15:00.000Z");
  });

  it("skips reminders that are more than six hours stale", async () => {
    const user = await createUser(t.db);
    await saveSubscription(user.id, sub);
    await createReminder(user.id, "Africa/Cairo", input, new Date("2026-12-12T08:00:00Z"));
    const { sent, sender } = recorder();
    expect(await sendDueReminders(new Date("2026-12-13T12:00:00Z"), sender)).toEqual({ sent: 0, skipped: 1 });
    expect(sent).toHaveLength(0);
  });

  it("drops push subscriptions the push service says are gone", async () => {
    const user = await createUser(t.db);
    await saveSubscription(user.id, sub);
    await createReminder(user.id, "Africa/Cairo", input, new Date("2026-12-12T08:00:00Z"));
    await sendDueReminders(new Date("2026-12-13T04:16:00Z"), recorder(410).sender);
    expect(await t.db.select().from(pushSubscriptions)).toHaveLength(0);
  });

  it("only lets the owner delete a reminder", async () => {
    const owner = await createUser(t.db);
    const other = await createUser(t.db);
    const id = await createReminder(owner.id, "Africa/Cairo", input);
    await deleteReminder(other.id, id);
    expect(await t.db.select().from(reminders).where(eq(reminders.id, id))).toHaveLength(1);
    await deleteReminder(owner.id, id);
    expect(await t.db.select().from(reminders).where(eq(reminders.id, id))).toHaveLength(0);
  });

  it("rejects invalid input", async () => {
    const user = await createUser(t.db);
    await expect(createReminder(user.id, "Africa/Cairo", { ...input, timeOfDay: "25:00" })).rejects.toThrow();
    await expect(createReminder(user.id, "Africa/Cairo", { ...input, daysOfWeek: [] })).rejects.toThrow();
  });
});
