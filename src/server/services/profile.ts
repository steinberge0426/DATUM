/** Profile, preferences and onboarding answers. Every function is scoped by userId. */
import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  bodyMetrics,
  personalRecords,
  profiles,
  uploads,
  users,
  userSettings,
  workouts,
  type Equipment,
  type Experience,
  type Goal,
  type NotificationPrefs,
  type ProgressionPrefs,
} from "@/server/db/schema";
import { newId } from "@/server/auth/tokens";
import { dateInTz, todayInTz } from "@/domain/dates";
import { weeklyStreak } from "@/domain/schedule";
import { defaultProgressionPrefs } from "@/domain/progression";
import { fromKg, roundDisplayWeight, toKg, type UnitSystem } from "@/domain/units";
import type { OneRmFormula } from "@/domain/one-rm";
import { ensureUserRows, getSettings, type ResolvedSettings } from "./settings";
import { deleteUpload } from "./uploads";
import { currentEnrollment } from "./program-library";
import { headlineRecords } from "./history";
import { nowDate } from "@/server/clock";

export type ProfileFields = {
  goal: Goal | null;
  experience: Experience | null;
  daysPerWeek: number | null;
  equipment: Equipment[] | null;
  location: "commercial_gym" | "home_gym" | "minimal" | null;
  heightCm: number | null;
};

export async function trainingStats(userId: string, settings: ResolvedSettings) {
  const [done, prs] = await Promise.all([
    db
      .select({ startedAt: workouts.startedAt, completedAt: workouts.completedAt, vol: workouts.totalVolumeKg })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.status, "completed"), isNull(workouts.deletedAt))),
    db
      .select({ workoutId: personalRecords.workoutId, exerciseId: personalRecords.exerciseId, kind: personalRecords.kind, previousValue: personalRecords.previousValue })
      .from(personalRecords)
      .where(eq(personalRecords.userId, userId)),
  ]);
  const today = todayInTz(settings.timezone, await nowDate());
  const dates = done.map((w) => dateInTz((w.completedAt ?? w.startedAt).getTime(), settings.timezone));
  return {
    totalWorkouts: done.length,
    totalVolumeKg: done.reduce((a, w) => a + (w.vol ?? 0), 0),
    // Same rule as the progress screen and workout summaries: improvements over a previous
    // best, headline kinds only, one per exercise per workout. Baselines are not PRs.
    prCount: headlineRecords(prs).length,
    streakWeeks: weeklyStreak(dates, today, settings.weekStartsOn),
  };
}

export async function getProfileOverview(userId: string) {
  const [user, profile, settings, enrollment, latestWeight] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl, createdAt: users.createdAt, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((r) => r[0]),
    db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1).then((r) => r[0] ?? null),
    getSettings(userId),
    currentEnrollment(userId),
    db
      .select({ weightKg: bodyMetrics.weightKg, date: bodyMetrics.date })
      .from(bodyMetrics)
      .where(and(eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt), sql`${bodyMetrics.weightKg} is not null`))
      .orderBy(desc(bodyMetrics.date), desc(bodyMetrics.createdAt))
      .limit(1)
      .then((r) => r[0] ?? null),
  ]);
  if (!user) return null;
  const stats = await trainingStats(userId, settings);
  return { user, profile, settings, enrollment, latestWeight, stats };
}

/** Current answers, used to prefill onboarding when someone runs it again. */
export async function getOnboardingDefaults(userId: string) {
  const [profile, settingsRow, latest] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1).then((r) => r[0] ?? null),
    db.select({ units: userSettings.units }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1).then((r) => r[0] ?? null),
    db
      .select({ weightKg: bodyMetrics.weightKg })
      .from(bodyMetrics)
      .where(and(eq(bodyMetrics.userId, userId), isNull(bodyMetrics.deletedAt), sql`${bodyMetrics.weightKg} is not null`))
      .orderBy(desc(bodyMetrics.date), desc(bodyMetrics.createdAt))
      .limit(1)
      .then((r) => r[0] ?? null),
  ]);
  const onboarded = profile?.onboardedAt != null;
  return {
    onboarded,
    goal: profile?.goal ?? null,
    experience: profile?.experience ?? null,
    daysPerWeek: profile?.daysPerWeek ?? null,
    equipment: profile?.equipment ?? null,
    location: profile?.location ?? null,
    // Signup stores metric by default; only treat units as answered after onboarding.
    units: onboarded ? (settingsRow?.units ?? null) : null,
    bodyweightKg: latest?.weightKg ?? null,
    heightCm: profile?.heightCm ?? null,
  };
}

export async function updateName(userId: string, name: string) {
  await db.update(users).set({ name: name.trim(), updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function updateProfileFields(userId: string, fields: Partial<ProfileFields>) {
  await ensureUserRows(userId);
  await db
    .update(profiles)
    .set({ ...fields, updatedAt: new Date() })
    .where(eq(profiles.userId, userId));
}

/**
 * Switch unit system. Progression increments are stored in the user's units, so they are
 * reset to the new defaults when untouched, otherwise converted and rounded.
 */
export async function changeUnits(userId: string, units: UnitSystem) {
  await ensureUserRows(userId);
  const current = await getSettings(userId);
  if (current.units === units) return;
  const oldDefaults = defaultProgressionPrefs(current.units);
  const newDefaults = defaultProgressionPrefs(units);
  const p = current.progressionPrefs;
  // Per field: an untouched default becomes the new system's default; a custom value is converted.
  const convert = (key: "upperIncrement" | "lowerIncrement" | "accessoryIncrement") => {
    if (p[key] === oldDefaults[key]) return newDefaults[key];
    const next = roundDisplayWeight(fromKg(toKg(p[key], current.units), units), units);
    return next > 0 ? next : newDefaults[key];
  };
  const progressionPrefs: ProgressionPrefs = {
    style: p.style,
    upperIncrement: convert("upperIncrement"),
    lowerIncrement: convert("lowerIncrement"),
    accessoryIncrement: convert("accessoryIncrement"),
  };
  await db.update(userSettings).set({ units, progressionPrefs, updatedAt: new Date() }).where(eq(userSettings.userId, userId));
}

export type SettingsPatch = {
  restTimerDefaultSec?: number;
  restTimerAutoStart?: boolean;
  restTimerSound?: boolean;
  effortScale?: "rir" | "rpe";
  oneRmFormula?: OneRmFormula;
  theme?: "dark" | "light" | "system";
  weekStartsOn?: number;
  timezone?: string;
  profileVisibility?: "private" | "followers" | "public";
  notificationPrefs?: Partial<NotificationPrefs>;
  progressionPrefs?: Partial<ProgressionPrefs>;
};

export async function updateSettings(userId: string, patch: SettingsPatch) {
  await ensureUserRows(userId);
  const current = await getSettings(userId);
  const { notificationPrefs, progressionPrefs, ...rest } = patch;
  await db
    .update(userSettings)
    .set({
      ...rest,
      ...(notificationPrefs ? { notificationPrefs: { ...current.notificationPrefs, ...notificationPrefs } } : {}),
      ...(progressionPrefs ? { progressionPrefs: { ...current.progressionPrefs, ...progressionPrefs } } : {}),
      updatedAt: new Date(),
    })
    .where(eq(userSettings.userId, userId));
}

export class ProfileError extends Error {}

/** Point the user's avatar at one of their own avatar uploads and drop the previous one. */
export async function setAvatar(userId: string, uploadId: string) {
  const row = (
    await db
      .select({ id: uploads.id })
      .from(uploads)
      .where(and(eq(uploads.id, uploadId), eq(uploads.userId, userId), eq(uploads.purpose, "avatar"), isNull(uploads.deletedAt)))
      .limit(1)
  )[0];
  if (!row) throw new ProfileError("That photo could not be found. Upload it again.");
  const previous = await previousAvatarId(userId);
  await db.update(users).set({ avatarUrl: `/api/uploads/${row.id}`, updatedAt: new Date() }).where(eq(users.id, userId));
  if (previous && previous !== row.id) await deleteUpload(userId, previous);
}

export async function removeAvatar(userId: string) {
  const previous = await previousAvatarId(userId);
  await db.update(users).set({ avatarUrl: null, updatedAt: new Date() }).where(eq(users.id, userId));
  if (previous) await deleteUpload(userId, previous);
}

async function previousAvatarId(userId: string) {
  const u = (await db.select({ avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, userId)).limit(1))[0];
  const m = u?.avatarUrl?.match(/^\/api\/uploads\/([0-9a-f-]{36})$/i);
  return m?.[1] ?? null;
}

export type OnboardingAnswers = {
  goal: Goal;
  experience: Experience;
  daysPerWeek: number;
  equipment: Equipment[];
  location: "commercial_gym" | "home_gym" | "minimal";
  units: UnitSystem;
  /** In the chosen units. */
  bodyweight: number | null;
  heightCm: number | null;
};

export async function saveOnboarding(userId: string, a: OnboardingAnswers) {
  await ensureUserRows(userId, { units: a.units });
  await changeUnits(userId, a.units);
  await db
    .update(profiles)
    .set({
      goal: a.goal,
      experience: a.experience,
      daysPerWeek: a.daysPerWeek,
      equipment: a.equipment,
      location: a.location,
      heightCm: a.heightCm,
      onboardedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(profiles.userId, userId));

  if (a.bodyweight != null) {
    const settings = await getSettings(userId);
    const date = todayInTz(settings.timezone, await nowDate());
    const weightKg = Math.round(toKg(a.bodyweight, a.units) * 100) / 100;
    const existing = (
      await db
        .select({ id: bodyMetrics.id })
        .from(bodyMetrics)
        .where(and(eq(bodyMetrics.userId, userId), eq(bodyMetrics.date, date), isNull(bodyMetrics.deletedAt)))
        .limit(1)
    )[0];
    if (existing) {
      await db.update(bodyMetrics).set({ weightKg, updatedAt: new Date() }).where(and(eq(bodyMetrics.id, existing.id), eq(bodyMetrics.userId, userId)));
    } else {
      await db.insert(bodyMetrics).values({ id: newId(), userId, date, weightKg });
    }
  }
}
