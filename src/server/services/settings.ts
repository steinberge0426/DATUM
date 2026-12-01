import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { profiles, userSettings, type NotificationPrefs, type ProgressionPrefs } from "@/server/db/schema";
import { defaultProgressionPrefs } from "@/domain/progression";
import type { UnitSystem } from "@/domain/units";
import type { OneRmFormula } from "@/domain/one-rm";

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  workoutReminders: true,
  reminderTime: "07:00",
  programMilestones: true,
  personalRecords: true,
  streakReminders: false,
  programUpdates: true,
};

export type ResolvedSettings = {
  units: UnitSystem;
  restTimerDefaultSec: number;
  restTimerAutoStart: boolean;
  restTimerSound: boolean;
  effortScale: "rir" | "rpe";
  oneRmFormula: OneRmFormula;
  theme: "dark" | "light" | "system";
  weekStartsOn: number;
  timezone: string;
  notificationPrefs: NotificationPrefs;
  progressionPrefs: ProgressionPrefs;
  profileVisibility: "private" | "followers" | "public";
};

export async function getSettings(userId: string): Promise<ResolvedSettings> {
  const row = (await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1))[0];
  const units = (row?.units ?? "metric") as UnitSystem;
  return {
    units,
    restTimerDefaultSec: row?.restTimerDefaultSec ?? 120,
    restTimerAutoStart: row?.restTimerAutoStart ?? true,
    restTimerSound: row?.restTimerSound ?? true,
    effortScale: row?.effortScale ?? "rir",
    oneRmFormula: row?.oneRmFormula ?? "epley",
    theme: row?.theme ?? "dark",
    weekStartsOn: row?.weekStartsOn ?? 1,
    timezone: row?.timezone ?? "UTC",
    notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, ...(row?.notificationPrefs ?? {}) },
    progressionPrefs: { ...defaultProgressionPrefs(units), ...(row?.progressionPrefs ?? {}) },
    profileVisibility: row?.profileVisibility ?? "private",
  };
}

export async function ensureUserRows(userId: string, init?: { units?: UnitSystem; timezone?: string }) {
  await db
    .insert(userSettings)
    .values({
      userId,
      units: init?.units ?? "metric",
      timezone: init?.timezone ?? "UTC",
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
      progressionPrefs: defaultProgressionPrefs(init?.units ?? "metric"),
    })
    .onConflictDoNothing();
  await db.insert(profiles).values({ userId }).onConflictDoNothing();
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
