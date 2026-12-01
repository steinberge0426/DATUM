/**
 * Scheduled notification jobs. Run by /api/cron/reminders (e.g. Vercel Cron or any
 * scheduler hitting the endpoint every 15 minutes with CRON_SECRET).
 *
 * - Workout reminders: at the user's reminder time (their timezone) on days with a scheduled session.
 * - Streak reminders: Sunday evening if the user has not trained yet this week.
 * Each reminder is created at most once per user per day (dedupe on kind + date in href).
 */
import "server-only";
import { and, eq, gte, isNull, like } from "drizzle-orm";
import { db } from "@/server/db";
import { notifications, programEnrollments, programs, userSettings, workouts } from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { dateInTz, isoWeekday, startOfWeek, todayInTz } from "@/domain/dates";
import { buildSchedule, slotForDate, slotKey } from "@/domain/schedule";
import { DEFAULT_NOTIFICATION_PREFS } from "./settings";
import { completedSlots } from "./workouts";

function localMinutes(tz: string, now: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return (h % 24) * 60 + m;
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes();
  }
}

async function alreadySent(userId: string, kind: "workout_reminder" | "streak", marker: string) {
  const row = (
    await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.kind, kind), like(notifications.href, `%#${marker}`)))
      .limit(1)
  )[0];
  return !!row;
}

export async function runReminderJob(now = new Date()): Promise<{ workout: number; streak: number }> {
  let workout = 0;
  let streak = 0;
  const rows = await db
    .select({ settings: userSettings, enrollment: programEnrollments, program: programs })
    .from(userSettings)
    .leftJoin(programEnrollments, and(eq(programEnrollments.userId, userSettings.userId), eq(programEnrollments.status, "active")))
    .leftJoin(programs, eq(programs.id, programEnrollments.programId));

  for (const { settings, enrollment, program } of rows) {
    const prefs = { ...DEFAULT_NOTIFICATION_PREFS, ...(settings.notificationPrefs ?? {}) };
    const tz = settings.timezone;
    const today = todayInTz(tz, now);
    const minutes = localMinutes(tz, now);
    const [hh, mm] = prefs.reminderTime.split(":").map(Number);
    const due = hh * 60 + mm;

    if (prefs.workoutReminders && enrollment && program && minutes >= due && minutes < due + 60) {
      const schedule = buildSchedule({ startDate: enrollment.startDate, trainingWeekdays: enrollment.trainingWeekdays, durationWeeks: program.durationWeeks, weekStartsOn: settings.weekStartsOn });
      const slot = slotForDate(schedule, today);
      if (slot.inProgram && slot.dayNumber != null) {
        const done = await completedSlots(settings.userId, enrollment.id);
        if (!done.has(slotKey(slot.weekNumber, slot.dayNumber)) && !(await alreadySent(settings.userId, "workout_reminder", today))) {
          await db.insert(notifications).values({
            id: newId(),
            userId: settings.userId,
            kind: "workout_reminder",
            title: "Today's session is ready",
            body: `${program.name}: week ${slot.weekNumber}, day ${slot.dayNumber}. Loads are set from your last session.`,
            href: `/#${today}`,
          });
          workout++;
        }
      }
    }

    // Streak: Sunday from 18:00 local, nothing logged since the week started.
    if (prefs.streakReminders && isoWeekday(today) === 7 && minutes >= 18 * 60) {
      const weekStart = startOfWeek(today, settings.weekStartsOn);
      const recent = await db
        .select({ completedAt: workouts.completedAt })
        .from(workouts)
        .where(and(eq(workouts.userId, settings.userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt), gte(workouts.completedAt, new Date(now.getTime() - 8 * 86_400_000))));
      const trainedThisWeek = recent.some((w) => w.completedAt && dateInTz(w.completedAt.getTime(), tz) >= weekStart);
      if (!trainedThisWeek && !(await alreadySent(settings.userId, "streak", today))) {
        await db.insert(notifications).values({
          id: newId(),
          userId: settings.userId,
          kind: "streak",
          title: "No sessions logged this week",
          body: "A short session today keeps your weekly streak going.",
          href: `/workout#${today}`,
        });
        streak++;
      }
    }
  }
  return { workout, streak };
}
