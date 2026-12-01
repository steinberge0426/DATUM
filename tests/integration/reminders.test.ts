import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupDb, seedContent, makeUser } from "./helpers";
import { addDays, isoWeekday, startOfWeek, todayInTz } from "@/domain/dates";

let env: Awaited<ReturnType<typeof setupDb>>;

beforeAll(async () => {
  env = await setupDb();
});
afterAll(() => env.cleanup());

describe("reminder job", () => {
  it("creates one workout reminder on a scheduled day at the user's reminder time", async () => {
    const content = await seedContent();
    const u = await makeUser("rem@example.com");
    const S = await import("@/server/db/schema");
    const { enroll } = await import("@/server/services/programs");
    const { runReminderJob } = await import("@/server/services/reminders");
    // Train every weekday of the week containing "today" so today is always scheduled.
    const today = todayInTz("UTC");
    const wd = isoWeekday(today);
    const other = wd === 7 ? 1 : wd + 1;
    await enroll(u.id, content.programId, { startDate: startOfWeek(today, 1), trainingWeekdays: [wd, other].sort() });
    await env.db
      .update(S.userSettings)
      .set({ notificationPrefs: { workoutReminders: true, reminderTime: "07:00", programMilestones: true, personalRecords: true, streakReminders: false, programUpdates: true } })
      .where(eq(S.userSettings.userId, u.id));

    const at = new Date(`${today}T07:20:00Z`);
    const first = await runReminderJob(at);
    expect(first.workout).toBe(1);
    const again = await runReminderJob(new Date(`${today}T07:40:00Z`));
    expect(again.workout).toBe(0); // deduped
    const early = await runReminderJob(new Date(`${addDays(today, 0)}T05:00:00Z`));
    expect(early.workout).toBe(0);
    const rows = await env.db.select().from(S.notifications).where(eq(S.notifications.userId, u.id));
    expect(rows.filter((r) => r.kind === "workout_reminder")).toHaveLength(1);
  });
});
